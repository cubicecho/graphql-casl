/**
 * Argument scoping, `@vantreeseba/graphql-casl/scoping`: narrows a field's filter argument to the rows
 * the caller may read.
 *
 * @remarks
 * {@link scopeArgs} is for resolvers you cannot edit, such as generated CRUD. Injected arguments **bypass
 * GraphQL's input coercion**, so a filter in the wrong dialect may be ignored and leave the field unscoped:
 * match the adapter to the argument's input type. It scopes the field you name, not the relation fields
 * below it.
 *
 * @packageDocumentation
 */

import type { Action } from './ability.js';
import { rowFilter, UNRESTRICTED } from './accessibleBy.js';
import type { FilterAdapter } from './conditions.js';
import type { RequireCan, RequireCanBare } from './createCan.js';
import type { GraphQLAbility } from './graphqlAbility.js';
import { canInternalsOf, markScope } from './internal.js';
import { denialOf, type Rule } from './rules.js';

/** What {@link scopeArgs} does when the ability permits no row at all: `OnDenyAll.Nothing` is `'nothing'`. */
export const OnDenyAll = { Deny: 'deny', Nothing: 'nothing' } as const;
export type OnDenyAll = (typeof OnDenyAll)[keyof typeof OnDenyAll];

/** Options for {@link scopeArgs}. */
export interface ScopeOptions<TFilter> {
  /**
   * The dialect to fold the ability's rules into. It must produce what the target argument's input type
   * accepts.
   */
  adapter: FilterAdapter<TFilter>;
  /**
   * The argument to inject the filter into.
   *
   * @defaultValue `'where'`
   *
   * @remarks
   * `applyPermissions` rejects the map if the field has no argument by this name.
   */
  into?: string;
  /**
   * How to combine the caller's own filter with the scope.
   *
   * @defaultValue `adapter.and([clientFilter, scope])`
   *
   * @remarks
   * Never merge by spreading keys: a client filter of `{ OR: [...] }` would sit beside the scope, and the
   * scope would stop applying.
   */
  merge?: (clientFilter: unknown, scope: TFilter) => unknown;
  /**
   * What to do when the ability permits no row of this subject.
   *
   * @defaultValue `'deny'`
   *
   * @remarks
   * `'deny'` throws `Forbidden`, and is the only safe choice for a mutation. `'nothing'` injects
   * `adapter.nothing()`, which the adapter must supply, so the field resolves to an empty result.
   */
  onDenyAll?: OnDenyAll;
}

/** A `requireCan` from `createCan`, in either of its two shapes. */
export type Scopable<TSubjectMap extends Record<string, object>> =
  | RequireCan<TSubjectMap>
  | RequireCanBare<TSubjectMap>;

/**
 * A rule that narrows a field's filter argument to the rows the caller may `action`.
 *
 * @typeParam TSubjectMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @typeParam TFilter - The dialect's filter type.
 * @param requireCan - The builder `createCan` returned; its authentication check and ability are reused.
 * @param action - The action to scope for, e.g. `Actions.read`.
 * @param subject - The subject name whose rows are being filtered, e.g. `'Note'`.
 * @param options - The dialect and where to put the filter.
 * @returns A rule; not checkable.
 * @throws If `requireCan` is not from `createCan`, or `onDenyAll: 'nothing'` has no `adapter.nothing`.
 *
 * @remarks
 * It decides by rewriting arguments and calling the resolver, so the combinators reject it. Use `wrap` to
 * put a gate in front of it or to stack it with `onResult`.
 *
 * @example
 * ```ts
 * import { scopeArgs } from '@vantreeseba/graphql-casl/scoping';
 *
 * const permissions = {
 *   Query: {
 *     notes: scopeArgs(canUser, Actions.read, 'Note', { adapter: drizzleAdapter }),
 *   },
 * };
 * ```
 */
export function scopeArgs<TSubjectMap extends Record<string, object>, K extends keyof TSubjectMap & string, TFilter>(
  requireCan: Scopable<TSubjectMap>,
  action: Action,
  subject: K,
  options: ScopeOptions<TFilter>,
): Rule {
  const { adapter, merge } = options;
  const into = options.into ?? 'where';
  const onDenyAll = options.onDenyAll ?? OnDenyAll.Deny;

  if (onDenyAll === OnDenyAll.Nothing && typeof adapter.nothing !== 'function') {
    throw new Error(
      "graphql-casl: `scopeArgs` with `onDenyAll: 'nothing'` needs an adapter that supplies " +
        '`nothing()` — the filter matching no row. Add it, or use the default `deny`.',
    );
  }

  const internals = canInternalsOf(requireCan);
  if (!internals) {
    throw new Error(
      'graphql-casl: `scopeArgs` expects the `requireCan` returned by `createCan`, so it can ' +
        "reuse that factory's authentication check and per-request ability.",
    );
  }

  const scoped: Rule = async (resolve, parent, args, context, info) => {
    const ability = await internals.authorize(context);
    const filter = rowFilter(ability as unknown as GraphQLAbility<TSubjectMap>, action, subject, adapter);

    if (filter === null) {
      if (onDenyAll === OnDenyAll.Deny) {
        // Marked as a denial, so error control treats it like any other refusal.
        throw denialOf(false);
      }
      return resolve(parent, withArg(args, into, adapter.nothing?.()), context, info);
    }
    if (filter === UNRESTRICTED) {
      return resolve(parent, args, context, info);
    }

    const clientFilter = (args as Record<string, unknown> | null | undefined)?.[into];
    const combined =
      clientFilter === undefined || clientFilter === null
        ? filter
        : merge
          ? merge(clientFilter, filter)
          : adapter.and([clientFilter as TFilter, filter]);

    return resolve(parent, withArg(args, into, combined), context, info);
  };

  markScope(scoped, { into: [into] });
  return scoped;
}

/**
 * The field's args with one argument replaced. Never mutates the original.
 *
 * @param args - The field's arguments.
 * @param name - The argument to replace.
 * @param value - Its new value.
 * @returns A copy with the argument set.
 */
function withArg(args: unknown, name: string, value: unknown): Record<string, unknown> {
  const base = typeof args === 'object' && args !== null ? (args as Record<string, unknown>) : {};
  return { ...base, [name]: value };
}
