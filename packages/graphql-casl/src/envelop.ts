/**
 * The [envelop](https://the-guild.dev/graphql/envelop) integration,
 * `@vantreeseba/graphql-casl/envelop`: enforces a permissions map without wrapping the schema.
 *
 * @remarks
 * {@link useGraphQLCasl} calls {@link resolvePermissions}, so the map and its options mean what they mean
 * under `applyPermissions`, except on a subscription field. The plugin guards that field's `resolve` and
 * never its `subscribe`, so a denied caller still starts the source stream and is refused on each event.
 * `@envelop/core` and `@envelop/on-resolve` are optional peer dependencies that only this entry needs.
 *
 * @example
 * ```ts
 * import { createYoga } from 'graphql-yoga';
 * import { useGraphQLCasl } from '@vantreeseba/graphql-casl/envelop';
 *
 * const yoga = createYoga({
 *   schema,
 *   plugins: [useGraphQLCasl<Resolvers>({ permissions, fallbackRule: deny })],
 * });
 * ```
 *
 * @packageDocumentation
 */

import {
  handleStreamOrSingleExecutionResult,
  type OnExecuteDoneHookResultOnNextHookPayload,
  type Plugin,
} from '@envelop/core';
import { useOnResolve } from '@envelop/on-resolve';
import type { GraphQLField, GraphQLSchema } from 'graphql';
import {
  type ApplyPermissionsOptions,
  denialModeOf,
  type PermissionResolver,
  resolvePermissions,
} from './applyPermissions.js';
import { DenialMode, reportDenials } from './denials.js';
import { getOrCreate } from './internal.js';
import type { PermissionsMap } from './rules.js';

/**
 * Options for {@link useGraphQLCasl}: the permissions map, plus every option
 * {@link ApplyPermissionsOptions | `applyPermissions`} accepts.
 *
 * @typeParam TResolvers - Your generated `Resolvers` type.
 */
export interface GraphQLCaslPluginOptions<TResolvers>
  // The plugin never rebuilds a schema, so `inPlace` has no meaning here.
  extends Omit<ApplyPermissionsOptions, 'inPlace'> {
  /** The map to enforce. Validated against the schema when the schema arrives. */
  permissions: PermissionsMap<TResolvers>;
}

/**
 * An envelop plugin that enforces a {@link PermissionsMap}.
 *
 * @typeParam TResolvers - Your generated `Resolvers` type.
 * @typeParam TContext - The plugin's context type.
 * @param options - The map and the {@link ApplyPermissionsOptions}.
 * @returns The envelop plugin.
 * @throws `PermissionsError` If the options contradict each other.
 *
 * @remarks
 * The map is validated when envelop provides a schema, and again when one is swapped in; a stale map
 * throws a `PermissionsError` there. A field with no resolver of its own is guarded too. Filtered denials
 * are merged into the result, so there is no {@link reportDenials} call to add.
 *
 * @example
 * ```ts
 * const getEnveloped = envelop({
 *   plugins: [useSchema(schema), useGraphQLCasl<Resolvers>({ permissions })],
 * });
 * ```
 */
export function useGraphQLCasl<
  TResolvers,
  // biome-ignore lint/suspicious/noExplicitAny: envelop's own plugin context bound
  TContext extends Record<string, any> = Record<string, any>,
>(options: GraphQLCaslPluginOptions<TResolvers>): Plugin<TContext> {
  const { permissions, ...permissionOptions } = options;
  // `strict` alone sets the mode to `'filter'`, so the resolved mode decides on the report hook. This
  // also rejects contradictory options before any schema arrives.
  const filtering = denialModeOf(permissionOptions) === DenialMode.Filter;
  // `disabled` still validates on every schema, but installs no resolver hook.
  const enforcing = permissionOptions.disabled !== true;

  /** The lookup for each schema; envelop may hand over a new one at any point. */
  const resolvers = new WeakMap<GraphQLSchema, PermissionResolver>();
  /** Fields already wrapped, keyed on their definitions, so a rule is never applied twice to one field. */
  const guarded = new WeakSet<GraphQLField<unknown, unknown>>();

  /** Resolves the map against a schema once, then reuses that lookup. */
  function permissionsFor(schema: GraphQLSchema): PermissionResolver {
    return getOrCreate(resolvers, schema, () => resolvePermissions<TResolvers>(schema, permissions, permissionOptions));
  }

  /** Merges the denials held for a request into one result: a response, or one event of a stream. */
  function reportInto({ args, result, setResult }: OnExecuteDoneHookResultOnNextHookPayload<TContext>): void {
    const reported = reportDenials(args.contextValue, result);
    if (reported !== result) {
      setResult(reported);
    }
  }

  const plugin: Plugin<TContext> = {
    onPluginInit({ addPlugin }) {
      if (!enforcing) {
        return;
      }
      addPlugin(
        useOnResolve<TContext>(({ info, resolver, replaceResolver }) => {
          // `replaceResolver` is permanent for the field, but this callback runs on every call, so the
          // test for an already wrapped field stays one `WeakSet` lookup.
          const field = info.parentType.getFields()[info.fieldName];
          if (!field || guarded.has(field)) {
            return;
          }
          guarded.add(field);

          const rule = permissionsFor(info.schema)(info.parentType.name, info.fieldName);
          if (!rule) {
            return;
          }

          replaceResolver((root, args, context, resolveInfo) =>
            rule(
              // Not `async`, so a synchronous resolver stays synchronous. An argument the rule leaves
              // out is the current call's.
              (p = root, a = args, c = context, i = resolveInfo) =>
                resolver(p, a as Record<string, unknown>, c as TContext, i) as Promise<unknown>,
              root,
              args,
              context,
              resolveInfo,
            ),
          );
        }),
      );
    },

    // A broken map fails here, before any query runs.
    onSchemaChange({ schema }) {
      permissionsFor(schema);
    },
  };

  // Merges the denials a field could not carry itself once execution is done.
  if (filtering && enforcing) {
    plugin.onExecute = () => ({
      onExecuteDone: (payload) => handleStreamOrSingleExecutionResult(payload, reportInto),
    });
    // A subscription's events are executed without `onExecute`.
    plugin.onSubscribe = () => ({
      onSubscribeResult: (payload) => handleStreamOrSingleExecutionResult(payload, reportInto),
    });
  }

  return plugin;
}
