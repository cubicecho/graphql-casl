/**
 * The error-control wrapper every guarded field's rule runs in.
 *
 * @remarks
 * It tells a denial, a rule failure and a resolver error apart, and delivers each as `fallbackError`,
 * `allowExternalErrors`, `debug` and `onDeny` say. It runs once per field resolution, so it stays
 * synchronous when the rule and the resolver are.
 */

import type { GraphQLResolveInfo } from 'graphql';
import { DenialMode, type DenialReport, deliver, type Mask } from './denials.js';
import {
  type Check,
  type CheckableRule,
  DenialKind,
  denialKindOf,
  denialOf,
  isThenable,
  PLAIN_RULE,
  passes,
  type Rule,
  type RuleResult,
} from './rules.js';

/**
 * A replacement error for denials that did not name one: an `Error`, a message, or a mapper.
 *
 * @remarks
 * The mapper receives the original error and the resolver arguments, so the error can vary by field.
 */
export type FallbackError =
  | Error
  | string
  | ((
      original: unknown,
      parent: unknown,
      args: unknown,
      context: unknown,
      info: GraphQLResolveInfo,
    ) => Error | Promise<Error>);

/** The error-control options, resolved to their defaults. Internal. */
export interface ErrorControl {
  fallbackError: FallbackError | undefined;
  allowExternalErrors: boolean;
  debug: boolean;
  onDeny: DenialMode;
  report: DenialReport;
}

/**
 * Resolves a {@link FallbackError} to the error to throw.
 *
 * @param fallbackError - The option as passed.
 * @param original - The error being replaced.
 * @param parent - The field's parent value.
 * @param args - The field's arguments.
 * @param context - The request context.
 * @param info - The field's resolve info.
 * @returns The error to throw.
 */
async function resolveFallbackError(
  fallbackError: FallbackError,
  original: unknown,
  parent: unknown,
  args: unknown,
  context: unknown,
  info: GraphQLResolveInfo,
): Promise<Error> {
  if (typeof fallbackError === 'string') {
    return new Error(fallbackError);
  }
  if (typeof fallbackError === 'function') {
    return fallbackError(original, parent, args, context, info);
  }
  return fallbackError;
}

/**
 * A rule whose middleware is exactly "run `.check`, then `resolve`".
 *
 * @param rule - The rule to test.
 * @returns `true` when its check can be called directly.
 */
function isPlainRule(rule: Rule): rule is CheckableRule {
  return (rule as Partial<Record<typeof PLAIN_RULE, boolean>>)[PLAIN_RULE] === true;
}

/**
 * Wraps one field's rule with the error-control options.
 *
 * @param rule - The field's rule.
 * @param options - The resolved error-control options.
 * @param mask - Produces the field's masked value.
 * @returns The wrapped rule, or `rule` itself when no option applies.
 *
 * @remarks
 * A rule built by `rule()` is asked through its check, so a denial is a returned value and masking it
 * builds no `Error`. Any other rule runs as middleware: its denials carry a marker, what the wrapped
 * `resolve` threw is a resolver error, and anything else is a rule failure.
 */
export function withErrorControl(rule: Rule, options: ErrorControl, mask: Mask | undefined): Rule {
  const { fallbackError, allowExternalErrors, debug, onDeny, report } = options;
  const keepsErrors = !fallbackError && allowExternalErrors && !debug;
  const keepsDenials = !mask && onDeny !== DenialMode.Filter;
  const hasNothingToApply = keepsErrors && keepsDenials;
  if (hasNothingToApply) {
    return rule;
  }

  if (isPlainRule(rule)) {
    return withCheckedErrorControl(rule.check, options, mask);
  }

  return async (resolve, parent, args, context, info) => {
    // Compared by identity: the rule may catch and rethrow, and a denial thrown after a
    // successful resolve is not a resolver error.
    let resolverError: unknown;
    let threw = false;
    const tracked = async (
      p?: unknown,
      a?: unknown,
      c?: unknown,
      i?: GraphQLResolveInfo,
      // biome-ignore lint/suspicious/noExplicitAny: mirrors the resolver's return
    ): Promise<any> => {
      try {
        return await resolve(p, a, c, i);
      } catch (error) {
        resolverError = error;
        threw = true;
        throw error;
      }
    };

    try {
      return await rule(tracked, parent, args, context, info);
    } catch (error) {
      const isResolverError = threw && error === resolverError;
      const denialKind = isResolverError ? undefined : denialKindOf(error);

      // A rule that broke is not a denial, so `debug` rethrows its error untouched.
      const isBrokenRule = denialKind === undefined && !isResolverError;
      const rethrowsUntouched = isBrokenRule && debug;
      if (rethrowsUntouched) {
        throw error;
      }

      // A filtered denial keeps its words, except that `fallbackError` rewords a generic one.
      if (denialKind !== undefined && onDeny === DenialMode.Filter) {
        const denial =
          fallbackError && denialKind === DenialKind.Default
            ? await resolveFallbackError(fallbackError, error, parent, args, context, info)
            : (error as Error);
        return deliver(denial, mask, report, context, info);
      }

      // Only a denial is masked; a broken rule or a broken resolver still surfaces.
      if (mask && denialKind !== undefined) {
        return mask();
      }

      // An explicit denial is the rule author's own words; only the generic
      // default is replaced.
      if (denialKind === DenialKind.Explicit) {
        throw error;
      }
      if (isResolverError && allowExternalErrors) {
        throw error;
      }
      if (!fallbackError) {
        throw error;
      }

      throw await resolveFallbackError(fallbackError, error, parent, args, context, info);
    }
  };
}

/**
 * Wraps a rule that decides through its check. See {@link withErrorControl}.
 *
 * @param check - The rule's check.
 * @param options - The resolved error-control options.
 * @param mask - Produces the field's masked value.
 * @returns The wrapped rule.
 */
function withCheckedErrorControl(check: Check, options: ErrorControl, mask: Mask | undefined): Rule {
  const { fallbackError, allowExternalErrors, debug, onDeny, report } = options;
  const replaceResolverErrors = !allowExternalErrors && fallbackError !== undefined;

  /** Rejects with the `fallbackError` built for `original`. */
  function replaced(
    fallback: FallbackError,
    original: unknown,
    parent: unknown,
    args: unknown,
    context: unknown,
    info: GraphQLResolveInfo,
  ): Promise<never> {
    return resolveFallbackError(fallback, original, parent, args, context, info).then((error) => {
      throw error;
    });
  }

  /** Delivers a rule failure: rethrown untouched under `debug`, else replaced by `fallbackError`. */
  function failed(
    error: unknown,
    parent: unknown,
    args: unknown,
    context: unknown,
    info: GraphQLResolveInfo,
  ): Promise<never> {
    if (debug || !fallbackError) {
      return Promise.reject(error);
    }
    return replaced(fallbackError, error, parent, args, context, info);
  }

  /** Runs the resolver of an allowed field, replacing its errors if asked. */
  function allowed(
    resolve: Parameters<Rule>[0],
    parent: unknown,
    args: unknown,
    context: unknown,
    info: GraphQLResolveInfo,
  ): unknown {
    if (!replaceResolverErrors) {
      return resolve(parent, args, context, info);
    }
    let result: unknown;
    try {
      result = resolve(parent, args, context, info);
    } catch (error) {
      return replaced(fallbackError, error, parent, args, context, info);
    }
    return isThenable(result)
      ? Promise.resolve(result).catch((error) => replaced(fallbackError, error, parent, args, context, info))
      : result;
  }

  /** Delivers the check's answer: masks or rejects a denial, or runs the resolver. */
  function settle(
    result: RuleResult,
    resolve: Parameters<Rule>[0],
    parent: unknown,
    args: unknown,
    context: unknown,
    info: GraphQLResolveInfo,
  ): unknown {
    if (passes(result)) {
      return allowed(resolve, parent, args, context, info);
    }
    // Every denial is masked, whatever words it chose.
    if (mask && onDeny === DenialMode.Mask) {
      return mask();
    }
    const denial = denialOf(result);
    // An explicit denial is the rule author's own words; only the generic
    // default is replaced.
    const explicit = denialKindOf(denial) === DenialKind.Explicit;
    if (onDeny === DenialMode.Filter) {
      const isReworded = fallbackError && !explicit;
      if (isReworded) {
        return resolveFallbackError(fallbackError, denial, parent, args, context, info).then((error) =>
          deliver(error, mask, report, context, info),
        );
      }
      return deliver(denial, mask, report, context, info);
    }
    if (!fallbackError || explicit) {
      return Promise.reject(denial);
    }
    return replaced(fallbackError, denial, parent, args, context, info);
  }

  return (resolve, parent, args, context, info) => {
    let answer: RuleResult | Promise<RuleResult>;
    try {
      answer = check(parent, args, context, info);
    } catch (error) {
      return failed(error, parent, args, context, info);
    }
    if (isThenable(answer)) {
      return Promise.resolve(answer).then(
        (result) => settle(result, resolve, parent, args, context, info),
        (error) => failed(error, parent, args, context, info),
      );
    }
    // Synchronous when the check and the resolver both are, as `Rule` allows.
    return settle(answer, resolve, parent, args, context, info) as Promise<unknown>;
  };
}
