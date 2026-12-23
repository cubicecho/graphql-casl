/**
 * The schema-typed ability: a CASL `MongoAbility` whose conditions are typed against each subject's
 * fields.
 *
 * @remarks
 * Subjects are detected by `__typename`, which CASL's `TaggedInterface` accepts, so no
 * `__caslSubjectType__` is needed. Conditions use CASL's standard mongo-query operators, matched by its
 * own `mongoQueryMatcher`.
 */

import {
  AbilityBuilder,
  type AbilityOptionsOf,
  createMongoAbility,
  type MongoAbility,
  type RawRuleOf,
} from '@casl/ability';
import type { Action } from './ability.js';

/** Requires a literal `__typename` so CASL classifies the subject (type-level). */
type Tagged<K extends string, T> = T & { __typename: K };

/**
 * The CASL ability-tuple union derived from a {@link SubjectMap}.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * Each subject name is paired with its `__typename`-tagged object type and with the bare name, plus a
 * `[Action, 'all']` member for rules on every subject.
 */
export type GraphQLAbilities<TSubjectMap extends Record<string, object>> =
  | {
      [K in keyof TSubjectMap & string]: [Action, Tagged<K, TSubjectMap[K]> | K];
    }[keyof TSubjectMap & string]
  | [Action, 'all'];

/**
 * A CASL {@link https://casl.js.org | MongoAbility} whose conditions are typed against your schema.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * `can('update', 'Note', { userId })` only accepts fields that exist on `Note`.
 */
export type GraphQLAbility<TSubjectMap extends Record<string, object>> = MongoAbility<GraphQLAbilities<TSubjectMap>>;

/**
 * One serializable permission rule for a {@link GraphQLAbility}.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 *
 * @remarks
 * It is a plain JSON object, so rules can be stored in a database and rebuilt with
 * {@link buildGraphQLAbility}.
 */
export type GraphQLRule<TSubjectMap extends Record<string, object>> = RawRuleOf<GraphQLAbility<TSubjectMap>>;

/** Options accepted by {@link buildGraphQLAbility} / the builder's `build()`. */
export type GraphQLAbilityOptions<TSubjectMap extends Record<string, object>> = Partial<
  AbilityOptionsOf<GraphQLAbility<TSubjectMap>>
>;

/**
 * Reads a subject's `__typename`. CASL calls this for object subjects only.
 *
 * @param subject - The object subject.
 * @returns Its `__typename`.
 * @throws If that is missing or not a string, since CASL would silently deny an untagged object.
 */
function detectSubjectType(subject: { __typename?: unknown }): string {
  const typename = subject.__typename;
  if (typeof typename !== 'string') {
    throw new Error(
      'graphql-casl: subject is missing a string `__typename`. Tag it with `typed()` ' +
        '(from `createTyped`) before checking, or pass the bare subject-name string.',
    );
  }
  return typename;
}

/**
 * Builds CASL's ability options with `__typename` detection as the default.
 *
 * @param [overrides] - Options that replace the defaults; `undefined` values are ignored.
 * @returns The options.
 */
function gqlAbilityOptions<TSubjectMap extends Record<string, object>>(
  overrides?: GraphQLAbilityOptions<TSubjectMap>,
): AbilityOptionsOf<GraphQLAbility<TSubjectMap>> {
  // An override set to `undefined` must not replace the default `__typename` detection.
  const defined = Object.fromEntries(Object.entries(overrides ?? {}).filter(([, value]) => value !== undefined));
  return {
    detectSubjectType,
    ...defined,
    // Cast bridges our broad `__typename: string` reader to CASL's literal
    // `ExtractSubjectType` return; detection is validated by tests instead.
  } as unknown as AbilityOptionsOf<GraphQLAbility<TSubjectMap>>;
}

/**
 * Rebuilds a {@link GraphQLAbility} from stored {@link GraphQLRule}s, with `__typename` detection.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @param rules - The stored rules.
 * @param [options] - Extra CASL ability options to override or extend the defaults.
 * @returns The ability.
 *
 * @example
 * ```ts
 * const rules: GraphQLRule<AppSubjectMap>[] = await db.loadPermissionRules();
 * const ability = buildGraphQLAbility<AppSubjectMap>(rules);
 * ```
 */
export function buildGraphQLAbility<TSubjectMap extends Record<string, object>>(
  rules: GraphQLRule<TSubjectMap>[],
  options?: GraphQLAbilityOptions<TSubjectMap>,
): GraphQLAbility<TSubjectMap> {
  return createMongoAbility<GraphQLAbility<TSubjectMap>>(rules, gqlAbilityOptions(options));
}

/**
 * Creates a CASL `AbilityBuilder` typed against your {@link SubjectMap}.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @returns A typed `AbilityBuilder` whose `build()` adds `__typename` detection.
 *
 * @remarks
 * Store `builder.rules` or `ability.rules` to rebuild the ability later with {@link buildGraphQLAbility}.
 *
 * @example
 * ```ts
 * function defineAbilitiesFor(userId: string | undefined) {
 *   const { can, build } = createGraphQLAbility<AppSubjectMap>();
 *   if (!userId) return build(); // no rules: everything denied
 *   can('read', 'Note');
 *   can('update', 'Note', { userId });                  // equality
 *   can('read', 'Note', { status: { $in: ['live'] } }); // operators
 *   return build();
 * }
 * ```
 */
export function createGraphQLAbility<TSubjectMap extends Record<string, object>>() {
  const builder = new AbilityBuilder<GraphQLAbility<TSubjectMap>>(createMongoAbility);
  const build = builder.build;
  builder.build = (options?: GraphQLAbilityOptions<TSubjectMap>) => build(gqlAbilityOptions(options));
  return builder;
}
