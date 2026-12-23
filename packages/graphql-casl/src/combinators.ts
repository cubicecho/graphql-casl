/**
 * Logic combinators over {@link CheckableRule}s: `and`, `or`, `not`, `chain` and `race`.
 *
 * @remarks
 * Each returns a `CheckableRule`, so they nest. {@link wrap} composes *any* rules, including ones that
 * decide by running the resolver, and returns a plain {@link Rule}.
 */

import type { GraphQLResolveInfo } from 'graphql';
import { markScope, scopeInfoOf } from './internal.js';
import {
  type Check,
  type CheckableRule,
  denialFrom,
  isCheckableRule,
  isThenable,
  type Rule,
  type RuleResult,
  rule,
  whenSettled,
} from './rules.js';

/**
 * Extracts the operands' checks.
 *
 * @param combinator - The combinator's name, for the message.
 * @param rules - Its operands.
 * @returns One check per operand.
 * @throws If there are no operands, or one of them decides by running the resolver.
 */
function checksOf(combinator: string, rules: readonly Rule[]): Check[] {
  if (rules.length === 0) {
    throw new Error(`graphql-casl: \`${combinator}()\` needs at least one rule.`);
  }
  return rules.map((operand, index) => {
    if (!isCheckableRule(operand)) {
      throw new Error(
        `graphql-casl: \`${combinator}()\` operand ${index} is not a checkable rule, so its ` +
          'verdict cannot be evaluated without also running the resolver. Build it with `rule()` ' +
          'or `createCan(...)`. `createCan(...).onResult`, `scopeArgs(...)`, `validateArgs(...)` ' +
          'and `grants(...)` rules are never combinable — the first needs the resolved value to ' +
          'decide, the next two decide by rewriting the arguments and calling the resolver ' +
          'themselves, and the last tags what the resolver returned. Compose those with ' +
          '`wrap()` instead.',
      );
    }
    return operand.check;
  });
}

/**
 * Labels a combinator for error messages, e.g. `and(isSelf, isAdmin)`.
 *
 * @param combinator - The combinator's name.
 * @param rules - Its operands.
 * @returns The label.
 */
function label(combinator: string, rules: readonly Rule[]): string {
  return `${combinator}(${rules.map((r) => (isCheckableRule(r) ? r.ruleName : '') || '?').join(', ')})`;
}

/**
 * One operand's outcome under `or` or `race`: it passed, it denied, or it broke.
 *
 * @remarks
 * A broken operand is not a denial, so its error is kept apart and rethrown only if it decides the
 * outcome.
 */
type Outcome = { readonly denial: Error | undefined } | { readonly thrown: unknown };

/**
 * Runs one operand, catching a throw so it cannot reject the group.
 *
 * @param check - The operand's check.
 * @param parent - The field's parent value.
 * @param args - The field's arguments.
 * @param context - The request context.
 * @param info - The field's resolve info.
 * @returns The outcome, or a promise of it when the check is asynchronous.
 */
function outcomeOf(
  check: Check,
  parent: unknown,
  args: unknown,
  context: unknown,
  info: GraphQLResolveInfo,
): Outcome | Promise<Outcome> {
  let answer: RuleResult | Promise<RuleResult>;
  try {
    answer = check(parent, args, context, info);
  } catch (thrown) {
    return { thrown };
  }
  if (isThenable(answer)) {
    return Promise.resolve(answer).then(
      (result) => ({ denial: denialFrom(result) }),
      (thrown) => ({ thrown }),
    );
  }
  return { denial: denialFrom(answer) };
}

/**
 * Whether any of the operands' answers is still pending.
 *
 * @param values - The operands' answers.
 * @returns `true` when at least one is a promise.
 */
function anyPending<T>(values: readonly (T | Promise<T>)[]): values is Promise<T>[] {
  return values.some(isThenable);
}

/**
 * Runs every operand in parallel, settling synchronously when all of them do.
 *
 * @param checks - The operands' checks.
 * @param parent - The field's parent value.
 * @param args - The field's arguments.
 * @param context - The request context.
 * @param info - The field's resolve info.
 * @returns One outcome per check, in order.
 */
function outcomesOf(
  checks: readonly Check[],
  parent: unknown,
  args: unknown,
  context: unknown,
  info: GraphQLResolveInfo,
): Outcome[] | Promise<Outcome[]> {
  const outcomes = checks.map((check) => outcomeOf(check, parent, args, context, info));
  return anyPending(outcomes) ? Promise.all(outcomes) : (outcomes as Outcome[]);
}

/**
 * Whether an outcome is a pass.
 *
 * @param outcome - The outcome to read.
 * @returns `true` when the operand allowed the field.
 */
function passed(outcome: Outcome): boolean {
  return 'denial' in outcome && outcome.denial === undefined;
}

/**
 * Decides `or` or `race` once no operand has passed.
 *
 * @param outcomes - Every operand's outcome.
 * @returns The last operand's denial.
 * @throws If an operand broke: its own error, so it is not mistaken for a denial.
 */
function failureOf(outcomes: readonly Outcome[]): Error {
  const broken = outcomes.find((outcome) => 'thrown' in outcome);
  if (broken && 'thrown' in broken) {
    throw broken.thrown;
  }
  const last = outcomes[outcomes.length - 1] as { readonly denial: Error | undefined };
  return last.denial as Error;
}

/**
 * Passes when **every** operand passes.
 *
 * @param rules - The operands; each must be checkable.
 * @returns A checkable rule.
 * @throws If there are no operands, or one is not checkable.
 *
 * @remarks
 * Operands are evaluated **in parallel**, and the **first** failing operand's error is thrown. Use
 * {@link chain} when an expensive operand should be skipped once an earlier one has failed.
 *
 * @example
 * ```ts
 * Mutation: { publish: and(isAuthor, isNotBanned) }
 * ```
 */
export function and(...rules: Rule[]): CheckableRule {
  const checks = checksOf('and', rules);
  function firstDenial(results: readonly RuleResult[]): RuleResult {
    for (const result of results) {
      const denial = denialFrom(result);
      if (denial) {
        return denial;
      }
    }
    return true;
  }
  return rule(
    (parent, args, context, info) => {
      const answers = checks.map((check) => check(parent, args, context, info));
      return anyPending(answers) ? Promise.all(answers).then(firstDenial) : firstDenial(answers as RuleResult[]);
    },
    { name: label('and', rules) },
  );
}

/**
 * Passes when **any** operand passes.
 *
 * @param rules - The operands; each must be checkable.
 * @returns A checkable rule.
 * @throws If there are no operands, or one is not checkable.
 *
 * @remarks
 * Operands are evaluated **in parallel**, and when all of them fail the **last** operand's error is
 * thrown. One that **throws** counts as failed, so another can still carry the field; if none passes,
 * that error is rethrown unchanged. Use {@link race} to stop at the first operand that passes.
 *
 * @example
 * ```ts
 * Query: { invoice: or(isOwner, isAccountant) }
 * ```
 */
export function or(...rules: Rule[]): CheckableRule {
  const checks = checksOf('or', rules);
  function decide(outcomes: readonly Outcome[]): RuleResult {
    return outcomes.some(passed) ? true : failureOf(outcomes);
  }
  return rule(
    (parent, args, context, info) => {
      return whenSettled(outcomesOf(checks, parent, args, context, info), decide);
    },
    { name: label('or', rules) },
  );
}

/**
 * Sequential {@link and}: evaluates operands in order and stops at the first failure, throwing its
 * error.
 *
 * @param rules - The operands, in evaluation order.
 * @returns A checkable rule.
 * @throws If there are no operands, or one is not checkable.
 *
 * @example
 * ```ts
 * Query: { document: chain(isAuthenticated, isInOrg, askOpenFga) }
 * ```
 */
export function chain(...rules: Rule[]): CheckableRule {
  const checks = checksOf('chain', rules);
  return rule(
    (parent, args, context, info) => {
      // A plain loop until an operand is pending; that one hands the rest of the walk to a promise.
      function from(index: number): RuleResult | Promise<RuleResult> {
        for (let i = index; i < checks.length; i++) {
          const answer = checks[i](parent, args, context, info);
          if (isThenable(answer)) {
            return Promise.resolve(answer).then((result) => denialFrom(result) ?? from(i + 1));
          }
          const denial = denialFrom(answer);
          if (denial) {
            return denial;
          }
        }
        return true;
      }
      return from(0);
    },
    { name: label('chain', rules) },
  );
}

/**
 * Sequential {@link or}: evaluates operands in order and stops at the first one that passes.
 *
 * @param rules - The operands, in evaluation order.
 * @returns A checkable rule.
 * @throws If there are no operands, or one is not checkable.
 *
 * @remarks
 * When all of them fail, the last operand's error is thrown. One that **throws** counts as failed and
 * the next still runs; its error is rethrown only if no operand passes.
 *
 * @example
 * ```ts
 * Query: { report: race(isCachedAsAllowed, askOpenFga) }
 * ```
 */
export function race(...rules: Rule[]): CheckableRule {
  const checks = checksOf('race', rules);
  return rule(
    (parent, args, context, info) => {
      const outcomes: Outcome[] = [];
      // A plain loop until an operand is pending; that one hands the rest of the walk to a promise.
      function from(index: number): RuleResult | Promise<RuleResult> {
        for (let i = index; i < checks.length; i++) {
          const outcome = outcomeOf(checks[i], parent, args, context, info);
          if (isThenable(outcome)) {
            return outcome.then((settled) => {
              if (passed(settled)) {
                return true;
              }
              outcomes.push(settled);
              return from(i + 1);
            });
          }
          if (passed(outcome)) {
            return true;
          }
          outcomes.push(outcome);
        }
        return failureOf(outcomes);
      }
      return from(0);
    },
    { name: label('race', rules) },
  );
}

/**
 * Inverts a rule: passes when the operand denies, denies when it passes.
 *
 * @param operand - The rule to invert.
 * @param [error] - The denial message or error to use when `operand` passes.
 * @returns A checkable rule.
 * @throws If the operand is not checkable.
 *
 * @remarks
 * The operand's own error is discarded. Without `error`, the rule denies with `Forbidden`.
 *
 * @example
 * ```ts
 * Mutation: { deleteAccount: not(isImpersonating, 'Not while impersonating') }
 * ```
 */
export function not(operand: Rule, error?: string | Error): CheckableRule {
  const [check] = checksOf('not', [operand]);
  const invert = (result: RuleResult): RuleResult => (denialFrom(result) ? true : (error ?? false));
  return rule(
    (parent, args, context, info) => {
      return whenSettled((check as Check)(parent, args, context, info), invert);
    },
    { name: label('not', [operand]) },
  );
}

/**
 * Composes rules as nested middleware: each one receives the next as its `resolve`, and the last
 * receives the field's real resolver.
 *
 * @param rules - The rules to nest, outermost first.
 * @returns A rule; never checkable, so not an operand of the combinators.
 * @throws If there are no rules, or one is not a function.
 *
 * @remarks
 * It accepts any rule, including those that decide by running the resolver: `onResult`, `scopeArgs`,
 * `validateArgs` and `grants`. A rule that never calls its `resolve` stops the nesting there. When every
 * rule is checkable, {@link chain} does the same and stays combinable.
 *
 * @example
 * ```ts
 * Query: {
 *   notes: wrap(isNotBanned, scopeArgs(canUser, Actions.read, 'Note', { adapter })),
 * }
 * ```
 */
export function wrap(...rules: Rule[]): Rule {
  if (rules.length === 0) {
    throw new Error('graphql-casl: `wrap()` needs at least one rule.');
  }
  for (const [index, operand] of rules.entries()) {
    if (typeof operand !== 'function') {
      throw new Error(`graphql-casl: \`wrap()\` operand ${index} is ${typeof operand}, not a rule.`);
    }
  }

  const composed = rules.reduceRight<Rule>(
    (next, current) => (resolve, parent, args, context, info) =>
      current(
        // What `current` believes is the resolver. An argument it leaves out is the
        // current call's, as it is under `graphql-middleware`.
        (nextParent = parent, nextArgs = args, nextContext = context, nextInfo = info) =>
          next(resolve, nextParent, nextArgs, nextContext, nextInfo),
        parent,
        args,
        context,
        info,
      ),
    (resolve, parent, args, context, info) => resolve(parent, args, context, info as GraphQLResolveInfo),
  );

  // Scoping rules advertise the argument they rewrite, so `applyPermissions` can check the field
  // declares it. The composed rule re-advertises every one beneath it.
  const targets = [...new Set(rules.flatMap((operand) => scopeInfoOf(operand)?.into ?? []))];
  if (targets.length > 0) {
    markScope(composed, { into: targets });
  }
  return composed;
}
