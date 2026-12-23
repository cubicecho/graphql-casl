/**
 * The {@link createCan} factory — the central piece tying a CASL ability to the
 * `graphql-middleware` {@link Rule} layer.
 */

import type { GraphQLResolveInfo } from 'graphql';
import type { AbilityLike, Action } from './ability.js';
import { isWeakKey, markCanInternals } from './internal.js';
import { recordsIn, settledResult } from './resolvedValue.js';
import {
  type CacheKey,
  type CacheMode,
  type CheckableRule,
  denialOf,
  NOT_AUTHENTICATED,
  type Rule,
  type RuleResult,
  rule,
  whenSettled,
} from './rules.js';

/**
 * What {@link createCan} does when a bare-subject check meets a subject whose only matching rules carry
 * conditions.
 *
 * @remarks
 * A bare check asks whether the action is possible at all, so CASL ignores the conditions and passes every
 * caller. `'warn'` allows it and logs once per rule; `'throw'` denies with an explanatory error. `'allow'`
 * says nothing, for a field whose rows the resolver filters.
 */
export const UnconditionedSubjectMode = { Warn: 'warn', Throw: 'throw', Allow: 'allow' } as const;
export type UnconditionedSubjectMode = (typeof UnconditionedSubjectMode)[keyof typeof UnconditionedSubjectMode];

/** Options for {@link createCan}. */
export interface CreateCanOptions {
  /**
   * How to handle a bare-subject check against a conditioned subject.
   *
   * @defaultValue `'warn'`
   *
   * @see {@link UnconditionedSubjectMode}
   */
  onUnconditionedSubject?: UnconditionedSubjectMode;
}

/**
 * Reads the `because('...')` reason of the rule that decided a check.
 *
 * @param ability - The ability that decided.
 * @param action - The action checked.
 * @param subject - The subject checked.
 * @param [field] - The field checked, for a field-level check.
 * @returns The reason, or `undefined` when the rule gave none.
 *
 * @remarks
 * CASL's own `ForbiddenError` carries the reason too, but its default message names the schema's types
 * to an unauthorized caller.
 */
function reasonFor(ability: AbilityLike, action: Action, subject: unknown, field?: string): string | undefined {
  const { relevantRuleFor } = ability as AbilityLike & ReasonIntrospection;
  if (typeof relevantRuleFor !== 'function') {
    return undefined;
  }
  const reason = relevantRuleFor.call(ability, action, subject, field)?.reason;
  return typeof reason === 'string' && reason.length > 0 ? reason : undefined;
}

/** The part of CASL's `PureAbility` that {@link reasonFor} reads; a hand-rolled ability may lack it. */
type ReasonIntrospection = {
  relevantRuleFor?: (action: Action, subject: unknown, field?: string) => { reason?: unknown } | undefined;
};

/**
 * The ability's verdict on a subject, with its `because(...)` reason on denial.
 *
 * @param ability - The ability to ask.
 * @param action - The action to check.
 * @param subject - A tagged subject instance, or a bare subject name.
 * @param [field] - The field to check, for a field-level check.
 * @returns `true`, the denying rule's reason, or `false` when it gave none.
 */
function verdictOf(ability: AbilityLike, action: Action, subject: unknown, field?: string): RuleResult {
  return ability.can(action, subject, field) ? true : (reasonFor(ability, action, subject, field) ?? false);
}

/** The part of CASL's `PureAbility` that {@link isUnconditionedCheck} reads; a hand-rolled ability may lack it. */
type RuleIntrospection = {
  rulesFor?: (action: Action, subjectType: string) => ReadonlyArray<{ conditions?: unknown; inverted?: boolean }>;
};

/**
 * Whether every rule granting `action` on `subject` carries conditions, which a bare check ignores.
 *
 * @param ability - The ability to inspect.
 * @param action - The action checked.
 * @param subject - The subject name checked.
 * @returns `true` when the bare check ignores conditions.
 *
 * @remarks
 * It returns `false` when the ability cannot be introspected, when no rule matches, and when any `cannot`
 * rule is in play.
 */
function isUnconditionedCheck(ability: AbilityLike, action: Action, subject: string): boolean {
  const { rulesFor } = ability as AbilityLike & RuleIntrospection;
  if (typeof rulesFor !== 'function') {
    return false;
  }
  const rules = rulesFor.call(ability, action, subject);
  if (!rules || rules.length === 0) {
    return false;
  }
  return rules.every((rule) => rule.inverted !== true && rule.conditions != null);
}

/**
 * The object an ability-level memo is keyed on.
 *
 * @param ability - The ability.
 * @returns Its `rules` array, or `undefined` when it exposes none.
 *
 * @remarks
 * CASL's `PureAbility` replaces its `rules` array on every `update()`, so the array's identity changes
 * when a verdict could. An ability without one may change in place, so it is not memoized.
 */
function rulesKeyOf(ability: AbilityLike): object | undefined {
  const rules = (ability as { rules?: unknown }).rules;
  return typeof rules === 'object' && rules !== null ? rules : undefined;
}

/**
 * Explains a bare-subject check against a subject whose rules all have conditions.
 *
 * @param action - The action checked.
 * @param subject - The subject name checked.
 * @returns The message.
 */
function unconditionedMessage(action: Action, subject: string): string {
  return (
    `graphql-casl: \`can('${action}', '${subject}')\` was checked without \`getSubjectData\`, ` +
    `but every rule granting '${action}' on '${subject}' has conditions. A bare subject name ` +
    'asks CASL whether the action is possible at all, so the conditions are not evaluated and ' +
    'the check passes for every caller. Pass a `getSubjectData` extractor to check the actual ' +
    "subject, or set `onUnconditionedSubject: 'allow'` on `createCan` if the possibility check " +
    'is intentional (e.g. a list field whose rows are filtered in the resolver).'
  );
}

/**
 * Whether the guarded field is a root mutation field.
 *
 * @param info - The field's resolve info.
 * @returns `true` for a field of the mutation root.
 */
function isMutationField(info: GraphQLResolveInfo): boolean {
  const mutationType = info.schema.getMutationType();
  return mutationType != null && info.parentType.name === mutationType.name;
}

/**
 * A subject tagger, typically `createTyped`'s `typed`: turns a subject name plus
 * field values into a `__typename`-tagged instance CASL can classify.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 */
export type BuildSubject<TSubjectMap extends Record<string, object>> = <K extends keyof TSubjectMap & string>(
  type: K,
  attrs: Partial<TSubjectMap[K]>,
) => unknown;

/**
 * The rule builder returned by {@link createCan} when a `buildSubject` tagger is provided.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * Without `getSubjectData` the rule checks the bare subject name. With it, the rule checks an instance
 * built from the field's `args` and `parent`, so the ability's conditions apply. Annotate those with your
 * generated `*Args` type and `ParentOf<UserResolvers['email']>`; the return is checked against the
 * subject's fields.
 */
export interface RequireCan<TSubjectMap extends Record<string, object>> {
  <
    K extends keyof TSubjectMap & string,
    TArgs extends Record<string, unknown> = Record<string, unknown>,
    TParent = unknown,
  >(
    action: Action,
    subject: K,
    getSubjectData?: (args: TArgs, parent: TParent) => Partial<TSubjectMap[K]>,
    options?: CanRuleOptions,
  ): CheckableRule;

  /**
   * Builds a rule that authorizes the **resolved value**.
   *
   * @see {@link RequireCanOnResult}
   */
  readonly onResult: RequireCanOnResult<TSubjectMap>;

  /**
   * Builds one rule that guards **every field of a type**, using CASL's field-level permissions.
   *
   * @see {@link RequireCanFields}
   */
  readonly fields: RequireCanFields<TSubjectMap>;
}

/**
 * Builds one rule that guards **every field of a type**, deciding each from CASL's field-level
 * permissions.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * The subject is the resolver's `parent`, or what `getSubjectData` makes of it. On a root field, which has
 * no parent object, the check falls back to the bare subject name. A field no ability rule covers is
 * denied.
 *
 * @example
 * ```ts
 * // abilities
 * can(Actions.read, Subject.User, ['id', 'name']);
 * can(Actions.read, Subject.User, ['email'], { id: userId }); // only your own
 *
 * // permissions map
 * User: canUser.fields(Actions.read, Subject.User),
 * ```
 */
export type RequireCanFields<TSubjectMap extends Record<string, object>> = <
  K extends keyof TSubjectMap & string,
  TParent = unknown,
  TArgs extends Record<string, unknown> = Record<string, unknown>,
>(
  action: Action,
  subject: K,
  getSubjectData?: (parent: TParent, args: TArgs) => Partial<TSubjectMap[K]>,
) => CheckableRule;

/**
 * Builds a rule that runs the resolver first and authorizes what it returned.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * Every record of a list must pass or the whole field is denied, and `null` is returned as it is.
 * `getSubjectData` receives each record, for a wrapper or a projection. **The resolver runs before the
 * check**, so the rule refuses a root mutation field without running it, and the combinators reject it.
 *
 * @example
 * ```ts
 * Query: {
 *   // authorizes the Note the resolver loaded, not `args.id`
 *   note: canUser.onResult(Actions.read, Subject.Note),
 * },
 * ```
 */
export type RequireCanOnResult<TSubjectMap extends Record<string, object>> = <
  K extends keyof TSubjectMap & string,
  TResult = unknown,
  TParent = unknown,
>(
  action: Action,
  subject: K,
  getSubjectData?: (result: TResult, parent: TParent) => Partial<TSubjectMap[K]>,
) => Rule;

/**
 * The rule builder returned by {@link createCan} when no `buildSubject` tagger is provided.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * Only bare-subject checks are possible: without a tagger, a built subject has no `__typename` and CASL
 * cannot classify it.
 */
export type RequireCanBare<TSubjectMap extends Record<string, object>> = <K extends keyof TSubjectMap & string>(
  action: Action,
  subject: K,
  getSubjectData?: undefined,
  options?: CanRuleOptions,
) => CheckableRule;

/** Options for one rule built by a {@link RequireCan} builder. */
export interface CanRuleOptions {
  /**
   * Reuses the rule's verdict within a request: a {@link CacheMode}, or a {@link CacheKey} function.
   *
   * @defaultValue `'no_cache'`
   *
   * @remarks
   * A bare-subject check is already answered once per ability, so this is for the conditioned form.
   * `'strict'` evaluates the conditions once per parent row, whatever number of its fields are selected.
   */
  cache?: CacheMode | CacheKey;
}

/**
 * Binds your ability builder and authentication check into a `requireCan(action, subject)` rule builder.
 *
 * @typeParam TContext - Your resolver context type.
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @param getAbility - Builds the ability for a request's context.
 * @param isAuthenticated - Returns whether the context represents a logged-in caller.
 * @param buildSubject - Tags a subject, typically `createTyped`'s `typed`.
 * @param [options] - The {@link CreateCanOptions}.
 * @returns The rule builder.
 *
 * @remarks
 * A rule denies with `Not authenticated` when `isAuthenticated` is not true, and with `Forbidden` or the
 * CASL reason when the ability denies the action. `getAbility` runs once per context object, and a
 * rejected build is not kept. A condition on a field that the parent resolver did not select fails,
 * so select every field your rules condition on.
 *
 * @example
 * ```ts
 * const canUser = createCan<Context, AppSubjectMap>(
 *   async (ctx) => defineAbilitiesFor(ctx.userId),
 *   (ctx) => ctx.userId != null,
 *   typed,
 * );
 *
 * const readUser = canUser(Actions.read, Subject.User); // the bare subject
 * const updateNote = canUser(Actions.update, Subject.Note, (args: MutationUpdateNoteArgs) => ({
 *   userId: args.userId,
 * }));
 * ```
 */
export function createCan<TContext, TSubjectMap extends Record<string, object>>(
  getAbility: (context: TContext) => Promise<AbilityLike>,
  isAuthenticated: (context: TContext) => boolean,
  buildSubject: BuildSubject<TSubjectMap>,
  options?: CreateCanOptions,
): RequireCan<TSubjectMap>;
/**
 * Binds your ability builder and authentication check into a builder of bare-subject rules.
 *
 * @typeParam TContext - Your resolver context type.
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @param getAbility - Builds the ability for a request's context.
 * @param isAuthenticated - Returns whether the context represents a logged-in caller.
 * @param [options] - The {@link CreateCanOptions}.
 * @returns The rule builder, without `getSubjectData`.
 */
export function createCan<TContext, TSubjectMap extends Record<string, object>>(
  getAbility: (context: TContext) => Promise<AbilityLike>,
  isAuthenticated: (context: TContext) => boolean,
  options?: CreateCanOptions,
): RequireCanBare<TSubjectMap>;
export function createCan<TContext, TSubjectMap extends Record<string, object>>(
  getAbility: (context: TContext) => Promise<AbilityLike>,
  isAuthenticated: (context: TContext) => boolean,
  buildSubjectOrOptions?: BuildSubject<TSubjectMap> | CreateCanOptions,
  maybeOptions?: CreateCanOptions,
): RequireCan<TSubjectMap> {
  const hasTagger = typeof buildSubjectOrOptions === 'function';
  const buildSubject = hasTagger ? buildSubjectOrOptions : undefined;
  const options = (hasTagger ? maybeOptions : buildSubjectOrOptions) ?? {};
  const onUnconditionedSubject = options.onUnconditionedSubject ?? UnconditionedSubjectMode.Warn;

  // One ability per context object, shared by every rule of this factory. An entry holds the pending
  // build until it settles, then the ability itself, so later fields read it synchronously.
  const abilityCache = new WeakMap<object, AbilityLike | Promise<AbilityLike>>();

  function resolveAbility(context: TContext): AbilityLike | Promise<AbilityLike> {
    // A context that is not an object cannot key a WeakMap, so its ability is built each time.
    if (!isWeakKey(context)) {
      return Promise.resolve(getAbility(context));
    }
    const cached = abilityCache.get(context);
    if (cached) {
      return cached;
    }
    const pending = Promise.resolve(getAbility(context));
    abilityCache.set(context, pending);
    pending.then(
      (ability) => abilityCache.set(context, ability),
      // Don't let one failed build poison every later field on the same request.
      () => abilityCache.delete(context),
    );
    return pending;
  }

  /** Authenticates the caller, then gets the request's ability. */
  async function authorize(context: TContext): Promise<AbilityLike> {
    if (!isAuthenticated(context)) {
      throw denialOf(NOT_AUTHENTICATED);
    }
    return resolveAbility(context);
  }

  /**
   * Runs `decide` against the request's ability, synchronously when it is already built. An anonymous
   * caller never triggers a build.
   */
  function withAbility(
    context: TContext,
    decide: (ability: AbilityLike) => RuleResult,
  ): RuleResult | Promise<RuleResult> {
    if (!isAuthenticated(context)) {
      return new Error(NOT_AUTHENTICATED);
    }
    const ability = resolveAbility(context);
    return whenSettled(ability, decide);
  }

  function requireCan<
    K extends keyof TSubjectMap & string,
    TArgs extends Record<string, unknown> = Record<string, unknown>,
    TParent = unknown,
  >(
    action: Action,
    subject: K,
    getSubjectData?: (args: TArgs, parent: TParent) => Partial<TSubjectMap[K]>,
    ruleOptions?: CanRuleOptions,
  ): CheckableRule {
    // The overloads forbid this, but plain JavaScript or a cast can reach it, and every request
    // would then be denied.
    if (getSubjectData && !buildSubject) {
      throw new Error(
        'createCan: `getSubjectData` requires a `buildSubject` tagger (e.g. `typed` from ' +
          '`createTyped`) to be passed to `createCan`; without it the subject has no ' +
          '`__typename` and CASL cannot match conditions.',
      );
    }
    // The warning depends on the ability, which only exists per request. It is logged once per rule.
    let warned = false;

    // A bare-subject check depends on the ability's rules alone, so its answer is memoized per
    // rules array.
    const bareVerdicts = new WeakMap<object, RuleResult>();
    function bareVerdict(ability: AbilityLike): RuleResult {
      const key = rulesKeyOf(ability);
      const memo = key && bareVerdicts.get(key);
      if (memo !== undefined) {
        return memo;
      }

      const isThrowing = onUnconditionedSubject === UnconditionedSubjectMode.Throw;
      const hasWarned = warned && !isThrowing;
      const isSilent = onUnconditionedSubject === UnconditionedSubjectMode.Allow || hasWarned;
      // The ability's rules are read only when the answer would be reported.
      const isReported = !isSilent && isUnconditionedCheck(ability, action, subject);
      let result: RuleResult | undefined;
      if (isReported) {
        if (isThrowing) {
          result = new Error(unconditionedMessage(action, subject));
        } else {
          warned = true;
          console.warn(unconditionedMessage(action, subject));
        }
      }
      result ??= verdictOf(ability, action, subject);
      if (key) {
        bareVerdicts.set(key, result);
      }
      return result;
    }

    const decide =
      getSubjectData && buildSubject
        ? (ability: AbilityLike, parent: unknown, args: unknown) =>
            verdictOf(ability, action, buildSubject(subject, getSubjectData(args as TArgs, parent as TParent)))
        : bareVerdict;

    // This check needs no resolver, so the rule is checkable and the combinators accept it.
    return rule(
      (parent, args, context) => withAbility(context as TContext, (ability) => decide(ability, parent, args)),
      { name: `can(${action}, ${subject})`, cache: ruleOptions?.cache },
    );
  }

  requireCan.fields = function fields<
    K extends keyof TSubjectMap & string,
    TParent = unknown,
    TArgs extends Record<string, unknown> = Record<string, unknown>,
  >(
    action: Action,
    subject: K,
    getSubjectData?: (parent: TParent, args: TArgs) => Partial<TSubjectMap[K]>,
  ): CheckableRule {
    if (!buildSubject) {
      throw new Error(
        'createCan: `fields` requires a `buildSubject` tagger (e.g. `typed` from ' +
          '`createTyped`) to be passed to `createCan`; without it the parent object has no ' +
          '`__typename` and CASL cannot classify it.',
      );
    }
    const tag = buildSubject;
    return rule(
      (parent, args, context, info) =>
        withAbility(context as TContext, (ability) => {
          // A root field has no parent to be the subject, so the bare name is checked.
          const instance =
            getSubjectData || (typeof parent === 'object' && parent !== null)
              ? tag(
                  subject,
                  getSubjectData
                    ? getSubjectData(parent as TParent, args as TArgs)
                    : (parent as Partial<TSubjectMap[K]>),
                )
              : subject;

          return verdictOf(ability, action, instance, info.fieldName);
        }),
      { name: `can(${action}, ${subject}, <field>)` },
    );
  };

  requireCan.onResult = function onResult<K extends keyof TSubjectMap & string, TResult = unknown, TParent = unknown>(
    action: Action,
    subject: K,
    getSubjectData?: (result: TResult, parent: TParent) => Partial<TSubjectMap[K]>,
  ): Rule {
    // Resolvers return plain rows with no `__typename`, so the tagger is required here.
    if (!buildSubject) {
      throw new Error(
        'createCan: `onResult` requires a `buildSubject` tagger (e.g. `typed` from ' +
          '`createTyped`) to be passed to `createCan`; without it the resolved value has no ' +
          '`__typename` and CASL cannot classify it.',
      );
    }
    const tag = buildSubject;
    return async (resolve, parent, args, context, info) => {
      const ability = await authorize(context);

      // Checked before resolving, so the mutation does not run at all.
      if (isMutationField(info)) {
        throw new Error(
          `graphql-casl: \`onResult\` cannot guard the mutation field \`${info.parentType.name}.${info.fieldName}\`. ` +
            'It authorizes the resolved value, so the resolver — and its side effects — would ' +
            'have to run before the check could deny it. Check the arguments up front with ' +
            '`canUser(action, subject, getSubjectData)`, or write a `Rule` by hand.',
        );
      }

      const result = await settledResult(await resolve(parent, args, context, info), info.returnType, info);
      for (const record of recordsIn(result)) {
        const data = getSubjectData
          ? getSubjectData(record as TResult, parent as TParent)
          : (record as Partial<TSubjectMap[K]>);
        const verdict = verdictOf(ability, action, tag(subject, data));
        if (verdict !== true) {
          // Marked as a denial, so error control can tell it from a rule that broke.
          throw denialOf(verdict);
        }
      }
      return result;
    };
  };

  // The `/scoping` entry point reuses this authentication check and ability memo.
  markCanInternals<TContext>(requireCan, { authorize });

  return requireCan as RequireCan<TSubjectMap>;
}
