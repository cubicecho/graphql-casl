/**
 * The `graphql-middleware` rule layer: the {@link Rule} shape, the {@link PermissionsMap} assembled from
 * rules, and the {@link accept} and {@link deny} primitives.
 */

import type { GraphQLResolveInfo } from 'graphql';
import { isWeakKey } from './internal.js';

type ResolveFn = (
  parent?: unknown,
  args?: unknown,
  context?: unknown,
  info?: GraphQLResolveInfo,
  // biome-ignore lint/suspicious/noExplicitAny: resolver resolve() must return any
) => Promise<any>;

/**
 * The callable middleware form used in {@link PermissionsMap} entries.
 *
 * @remarks
 * A rule receives the wrapped `resolve` plus the standard resolver arguments. It calls `resolve(...)` to
 * allow the field, or rejects to deny it. An allowed field may hand back a plain value when the resolver is
 * synchronous, as a GraphQL resolver may.
 */
export type Rule = (
  resolve: ResolveFn,
  parent: unknown,
  args: unknown,
  // biome-ignore lint/suspicious/noExplicitAny: accepts any concrete context type
  context: any,
  info: GraphQLResolveInfo,
  // biome-ignore lint/suspicious/noExplicitAny: resolver result is opaque to the rule
) => Promise<any>;

/**
 * What a {@link Check} may return.
 *
 * @remarks
 * `true` allows the field. `false` denies it with `Forbidden`, a `string` denies it with that message, and
 * an `Error` is thrown as it is. Any other value that slips past the types is read for its truthiness, so
 * `undefined` and `null` deny.
 */
export type RuleResult = boolean | string | Error;

/** The predicate behind a {@link CheckableRule}: the standard resolver arguments *without* `resolve`. */
export type Check = (
  parent: unknown,
  args: unknown,
  // biome-ignore lint/suspicious/noExplicitAny: accepts any concrete context type
  context: any,
  info: GraphQLResolveInfo,
) => RuleResult | Promise<RuleResult>;

/**
 * A {@link Rule} that also exposes its decision as a standalone {@link Check}.
 *
 * @remarks
 * It can be asked for a verdict without running the resolver, so it can be an operand of `and`, `or`,
 * `not`, `chain` and `race`. {@link rule}, `createCan(...)`, {@link accept} and {@link deny} are checkable.
 * Hand-written middleware and `createCan(...).onResult` are not.
 */
export interface CheckableRule extends Rule {
  /** The decision, callable without running the resolver. */
  readonly check: Check;
  /** A label used in combinator error messages. May be empty. */
  readonly ruleName: string;
}

/**
 * Marks an error as a rule's *denial*, not a failure of the rule or of the resolver beneath it.
 *
 * @remarks
 * The value records whether the check named the error. `fallbackError` replaces only a denial that did not.
 */
const DENIAL: unique symbol = Symbol.for('graphql-casl.denial');

/** The message of a denial whose rule gave no reason. Internal. */
export const FORBIDDEN = 'Forbidden';

/** The message of a denial for a caller who is not signed in. Internal. */
export const NOT_AUTHENTICATED = 'Not authenticated';

/** How a denial's error was chosen. Internal. */
export const DenialKind = { Default: 'default', Explicit: 'explicit' } as const;
export type DenialKind = (typeof DenialKind)[keyof typeof DenialKind];

/**
 * Reads the denial marker off an error. Internal.
 *
 * @param error - The thrown value.
 * @returns The kind, or `undefined` when the error came from a broken rule or from the resolver.
 */
export function denialKindOf(error: unknown): DenialKind | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  return (error as Record<symbol, DenialKind | undefined>)[DENIAL];
}

/**
 * Attaches the denial marker without making it visible to serialization.
 *
 * @param error - The error to mark; mutated.
 * @param kind - How the error was chosen.
 * @returns The same error.
 *
 * @remarks
 * An already-marked error keeps its kind, because a combinator marks the error its operand produced again.
 */
function markDenial(error: Error, kind: DenialKind): Error {
  if (denialKindOf(error) !== undefined) {
    return error;
  }
  Object.defineProperty(error, DENIAL, { value: kind, enumerable: false, configurable: true });
  return error;
}

/**
 * Whether a {@link RuleResult} allows the field, without building an error. Internal.
 *
 * @param result - What the check returned.
 * @returns `true` for `true`, and for a truthy value that is not a string or an `Error`.
 */
export function passes(result: RuleResult): boolean {
  if (result === true) {
    return true;
  }
  if (typeof result === 'string' || result instanceof Error) {
    return false;
  }
  return Boolean(result);
}

/**
 * Normalizes a {@link RuleResult} into the error to throw. Internal.
 *
 * @param result - What the check returned.
 * @returns The denial, or `undefined` for a pass.
 */
export function denialFrom(result: RuleResult): Error | undefined {
  return passes(result) ? undefined : denialOf(result);
}

/**
 * Builds the error for a result that did not pass. Internal.
 *
 * @param result - A result {@link passes} rejects.
 * @returns The rule's own error or message, marked explicit; otherwise a marked `Forbidden`.
 */
export function denialOf(result: RuleResult): Error {
  if (typeof result === 'string') {
    return markDenial(new Error(result), DenialKind.Explicit);
  }
  if (result instanceof Error) {
    return markDenial(result, DenialKind.Explicit);
  }
  return markDenial(new Error(FORBIDDEN), DenialKind.Default);
}

/**
 * How long one rule may reuse a check's answer.
 *
 * @remarks
 * `'no_cache'` evaluates it every time. `'contextual'` evaluates it once per request, for an answer that
 * depends only on the context. `'strict'` evaluates it once per request for each parent and set of
 * arguments; the field name is not part of that key.
 */
export const CacheMode = {
  NoCache: 'no_cache',
  Contextual: 'contextual',
  Strict: 'strict',
} as const;
export type CacheMode = (typeof CacheMode)[keyof typeof CacheMode];

/**
 * A custom cache key for {@link rule}'s `cache` option.
 *
 * @remarks
 * The check is evaluated once per request per distinct key. Primitives compare by value and objects by
 * identity, and `undefined` skips the cache for that call.
 *
 * @example
 * ```ts
 * const inOrg = rule(
 *   async (parent: { orgId: string }, _args, ctx) => ctx.orgs.has(parent.orgId),
 *   { name: 'inOrg', cache: (parent: { orgId: string }) => parent.orgId },
 * );
 * ```
 */
export type CacheKey = (
  parent: unknown,
  args: unknown,
  // biome-ignore lint/suspicious/noExplicitAny: accepts any concrete context type
  context: any,
  info: GraphQLResolveInfo,
) => unknown;

/**
 * Whether a check's answer is still pending. Internal.
 *
 * @param value - The answer.
 * @returns `true` for an object or a function with a `then` method, which is what GraphQL awaits.
 */
export function isThenable<T>(value: T | PromiseLike<T>): value is PromiseLike<T> {
  return isWeakKey(value) && typeof (value as PromiseLike<T>).then === 'function';
}

/**
 * Continues with a value now when it is ready, or after it settles when it is pending. Internal.
 *
 * @typeParam T - The settled value type.
 * @typeParam R - What the continuation returns.
 * @param value - The value, or a promise of it.
 * @param onValue - The continuation.
 * @returns The continuation's result, or a promise of it when `value` was pending.
 *
 * @remarks
 * Pass an existing function, not a fresh closure: this runs per field, and the
 * synchronous path should allocate nothing.
 */
export function whenSettled<T, R>(value: T | PromiseLike<T>, onValue: (value: T) => R): R | Promise<R> {
  return isThenable(value) ? Promise.resolve(value).then(onValue) : onValue(value);
}

/**
 * Whether two different values always differ in JSON.
 *
 * @param value - One value `JSON.stringify` visits, after its own `toJSON`.
 * @returns `false` for a value JSON drops or flattens, such as a `Set`, a class instance or `NaN`.
 */
function hasJsonForm(value: unknown): boolean {
  const isKeyedObject = typeof value === 'object' && value !== null && !Array.isArray(value);
  if (isKeyedObject) {
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || prototype === Object.prototype;
  }
  const isPrimitive = typeof value === 'string' || typeof value === 'boolean';
  return value === null || isPrimitive || Number.isFinite(value) || Array.isArray(value);
}

/**
 * Rewrites one value for a cache key: an object's keys are sorted.
 *
 * @param _key - Unused.
 * @param value - The value `JSON.stringify` visits.
 * @returns The value to serialize.
 * @throws If the value has no JSON form of its own.
 */
function keyReplacer(_key: string, value: unknown): unknown {
  if (!hasJsonForm(value)) {
    throw new TypeError('value has no JSON form');
  }
  const hasNoKeys = typeof value !== 'object' || value === null || Array.isArray(value);
  if (hasNoKeys) {
    return value;
  }
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * A stable key for a field's arguments, or `undefined` if none can be made.
 *
 * @param args - The field's arguments.
 * @returns The key; the same for two orderings of the same arguments.
 *
 * @remarks
 * Arguments that hold a value with no JSON form (a `BigInt`, a cycle, a `Set`, an upload) yield no key,
 * and the rule runs uncached for that call.
 */
function argsKey(args: unknown): string | undefined {
  if (args === null || args === undefined) {
    return '';
  }
  try {
    // Most fields take no arguments, so the empty object skips the round trip.
    const isEmpty = hasJsonForm(args) && typeof args === 'object' && !Array.isArray(args) && !hasKeys(args);
    return isEmpty ? '' : JSON.stringify(args, keyReplacer);
  } catch {
    return undefined;
  }
}

/**
 * Whether an object has any enumerable key, without listing them.
 *
 * @param value - The object to test.
 * @returns `true` at the first key.
 */
function hasKeys(value: object): boolean {
  for (const _ in value) {
    return true;
  }
  return false;
}

/**
 * Wraps a check so that one request evaluates it at most once per cache key.
 *
 * @param check - The check to cache.
 * @param mode - The cache mode, or a key function.
 * @returns The caching check.
 *
 * @remarks
 * A pending answer is stored as its promise, so concurrent fields share one call, and a rejection is
 * kept for the request. A synchronous answer is stored as its value, so a hit costs no promise.
 */
function memoize(check: Check, mode: Exclude<CacheMode, 'no_cache'> | CacheKey): Check {
  type Answer = RuleResult | Promise<RuleResult>;

  function evaluate(parent: unknown, args: unknown, context: unknown, info: GraphQLResolveInfo) {
    const answer = check(parent, args, context, info);
    return isThenable(answer) ? Promise.resolve(answer) : answer;
  }

  if (mode === CacheMode.Contextual) {
    // One slot per request; the parent and args are irrelevant by definition.
    const byContext = new WeakMap<object, Answer>();
    return (parent, args, context, info) => {
      // A context that is not an object cannot key the cache, so the check runs uncached.
      if (!isWeakKey(context)) {
        return check(parent, args, context, info);
      }
      const hit = byContext.get(context);
      if (hit !== undefined) {
        return hit;
      }
      const answer = evaluate(parent, args, context, info);
      byContext.set(context, answer);
      return answer;
    };
  }

  // 'strict' keys on the parent's identity and the arguments, a key function on what it returns. Both
  // use a map per request, then one per parent or custom key, then an answer per argument key.
  const keyOf = typeof mode === 'function' ? mode : undefined;
  const byContext = new WeakMap<object, Map<unknown, Map<string, Answer>>>();
  return (parent, args, context, info) => {
    if (!isWeakKey(context)) {
      return check(parent, args, context, info);
    }

    const parentKey = keyOf ? keyOf(parent, args, context, info) : parent;
    const key = keyOf ? '' : argsKey(args);
    // `undefined` from either means "unkeyable": run uncached for this call.
    if (parentKey === undefined || key === undefined) {
      return check(parent, args, context, info);
    }

    let slot = byContext.get(context);
    if (!slot) {
      slot = new Map();
      byContext.set(context, slot);
    }
    let byArgs = slot.get(parentKey);
    if (!byArgs) {
      byArgs = new Map();
      slot.set(parentKey, byArgs);
    }
    const hit = byArgs.get(key);
    if (hit !== undefined) {
      return hit;
    }
    const answer = evaluate(parent, args, context, info);
    byArgs.set(key, answer);
    return answer;
  };
}

/** Options for {@link rule}. */
export interface RuleOptions {
  /**
   * Labels the rule in combinator error messages.
   *
   * @defaultValue the check's own `name`
   */
  name?: string;
  /**
   * Reuses the check's answer within a request: a {@link CacheMode}, or a {@link CacheKey} function.
   *
   * @defaultValue `'no_cache'`
   */
  cache?: CacheMode | CacheKey;
}

/**
 * Marks a rule whose middleware is exactly "run `.check`, then `resolve`". Internal.
 *
 * @remarks
 * `applyPermissions` asks such a rule's check directly. A hand-written {@link CheckableRule} whose
 * middleware does more must not carry the mark.
 */
export const PLAIN_RULE: unique symbol = Symbol.for('graphql-casl.plainRule');

/**
 * Wraps a {@link Check} into a {@link CheckableRule}, usable in a `PermissionsMap` and as an operand of
 * the combinators.
 *
 * @param check - The predicate. See {@link RuleResult} for what it may return.
 * @param [options] - The {@link RuleOptions}.
 * @returns A checkable rule.
 *
 * @remarks
 * The check runs before the resolver, which never runs on a denial. An error raised *inside* the check
 * propagates unchanged and is not a denial.
 *
 * @example
 * ```ts
 * const isSelf = rule(
 *   (parent, args: { id: string }, ctx) =>
 *     args.id === ctx.userId || 'You may only read your own profile',
 *   { name: 'isSelf' },
 * );
 * ```
 */
export function rule(check: Check, options?: RuleOptions): CheckableRule {
  const mode = options?.cache ?? CacheMode.NoCache;
  // The combinators call `.check` directly, so the cache wraps the check, not the middleware.
  const cached = mode === CacheMode.NoCache ? check : memoize(check, mode);
  const middleware: Rule = (resolve, parent, args, context, info) => {
    let answer: RuleResult | Promise<RuleResult>;
    try {
      answer = cached(parent, args, context, info);
    } catch (error) {
      // A check that broke fails the field by rejection, never by a synchronous throw.
      return Promise.reject(error);
    }
    // A synchronous answer costs no promise, and a denial is still delivered as a rejection.
    if (!isThenable(answer)) {
      const denial = denialFrom(answer);
      return denial ? Promise.reject(denial) : resolve(parent, args, context, info);
    }
    return Promise.resolve(answer).then((result) => {
      const denial = denialFrom(result);
      if (denial) {
        throw denial;
      }
      return resolve(parent, args, context, info);
    });
  };
  return Object.assign(middleware, {
    check: cached,
    ruleName: options?.name ?? check.name ?? '',
    [PLAIN_RULE]: true,
  }) as CheckableRule;
}

/**
 * Whether a value is a {@link CheckableRule}, so the combinators accept it as an operand.
 *
 * @param value - The value to test.
 * @returns `true` when it was built by `rule()` or a combinator.
 */
export function isCheckableRule(value: unknown): value is CheckableRule {
  return typeof value === 'function' && typeof (value as CheckableRule).check === 'function';
}

/** An always-pass {@link CheckableRule}, for public fields that need no authorization. */
export const accept: CheckableRule = rule(() => true, { name: 'accept' });

/** An always-fail {@link CheckableRule}: denies with `Forbidden` without running the resolver. */
export const deny: CheckableRule = rule(() => false, { name: 'deny' });

/**
 * Resolver-map keys that are *not* schema fields.
 *
 * @remarks
 * `typescript-resolvers` emits `__isTypeOf` on object types and `__resolveType` on interfaces and unions.
 * Nothing resolves them, so a rule attached to one would never run.
 */
type ResolverInternalKeys = '__isTypeOf' | '__resolveType';

/**
 * The wildcard key, usable in place of a type name or a field name in a
 * {@link PermissionsMap}.
 */
export type Wildcard = '*';

/**
 * The {@link Wildcard} key as a value, for code that builds or reads a
 * {@link PermissionsMap} by key.
 */
export const WILDCARD: Wildcard = '*';

/** A type's guardable field names: its resolver keys, minus the discriminators. */
type FieldNamesOf<TFields> = Exclude<keyof NonNullable<TFields>, ResolverInternalKeys>;

/** Every guardable field name in the schema, for the field keys under a wildcard type. */
type AnyFieldName<TResolvers> = {
  [TypeName in keyof TResolvers]: FieldNamesOf<TResolvers[TypeName]>;
}[keyof TResolvers];

/**
 * The loose stand-in for a generated `Resolvers` type.
 *
 * @remarks
 * `PermissionsMap<AnyResolvers>` accepts any type and field name, so the map compiles without codegen.
 * `applyPermissions` still checks every key against the schema at startup. Swap in your generated
 * `Resolvers` to check the same map at compile time.
 *
 * @example
 * ```ts
 * const permissions: PermissionsMap<AnyResolvers> = {
 *   Query: { notes: canUser(Actions.read, Subject.Note) },
 * };
 * ```
 */
export type AnyResolvers = Record<string, Record<string, unknown>>;

/**
 * The permissions map applied to a schema via `applyPermissions`: type names, then field names, then
 * rules.
 *
 * @typeParam TResolvers - Your generated `Resolvers` type; without it, {@link AnyResolvers}.
 *
 * @remarks
 * A type may also map to one rule for all its fields. Exactly one entry guards a field, the most specific.
 * From highest to lowest, for a `Note` that implements `Node`:
 *
 * 1. `{ Note: { body: rule } }`
 * 2. `{ Node: { body: rule } }`, for a field the interface declares
 * 3. `{ Note: { '*': rule } }` or `{ Note: rule }`
 * 4. `{ Node: { '*': rule } }` or `{ Node: rule }`, and a union's `'*'`
 * 5. `{ '*': { body: rule } }`
 * 6. `{ '*': { '*': rule } }` or `{ '*': rule }`
 * 7. the `fallbackRule` option
 *
 * @example
 * ```ts
 * const permissions: PermissionsMap<Resolvers> = {
 *   Query: { me: canUser(Actions.read, Subject.User) },
 *   Mutation: { requestMagicLink: accept, deleteNotes: deny },
 *   Note: { '*': canUser(Actions.read, Subject.Note), id: accept },
 * };
 * ```
 */
export type PermissionsMap<TResolvers = AnyResolvers> = {
  [TypeName in keyof TResolvers | Wildcard]?:
    | Rule
    | {
        [FieldName in
          | (TypeName extends keyof TResolvers ? FieldNamesOf<TResolvers[TypeName]> : AnyFieldName<TResolvers>)
          | Wildcard]?: Rule;
      };
};
