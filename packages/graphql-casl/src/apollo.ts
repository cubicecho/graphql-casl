/**
 * The Apollo Server integration, `@vantreeseba/graphql-casl/apollo`: reports filtered denials into the
 * finished response.
 *
 * @remarks
 * The schema is still guarded with `applyPermissions`, which never sees the response. The plugin is
 * typed against the slice of Apollo Server's plugin contract it uses, which versions 4 and 5 share, so
 * `@apollo/server` is not a dependency.
 *
 * @example
 * ```ts
 * import { ApolloServer } from '@apollo/server';
 * import { applyPermissions } from '@vantreeseba/graphql-casl';
 * import { reportDenialsPlugin } from '@vantreeseba/graphql-casl/apollo';
 *
 * const server = new ApolloServer<Context>({
 *   schema: applyPermissions<Resolvers>(schema, permissions, { onDeny: 'filter' }),
 *   plugins: [reportDenialsPlugin()],
 * });
 * ```
 *
 * @packageDocumentation
 */

import type { ExecutionResult, FormattedExecutionResult, GraphQLError, GraphQLFormattedError } from 'graphql';
import { reportDenials } from './denials.js';

/**
 * The slice of Apollo Server's `GraphQLResponseBody` this plugin reads.
 *
 * @remarks
 * A `'single'` body is the whole result. An `'incremental'` one (`@defer`, `@stream`) is a stream of
 * payloads, which the plugin leaves alone.
 */
export type ApolloResponseBody = { kind: 'single'; singleResult: FormattedExecutionResult } | { kind: 'incremental' };

/**
 * The slice of Apollo Server's `ApolloServerPlugin` that {@link reportDenialsPlugin} implements.
 *
 * @remarks
 * Every hook Apollo defines is optional, so the object goes into `plugins` as it is.
 */
export interface ReportDenialsApolloPlugin {
  requestDidStart(requestContext: { contextValue: unknown }): Promise<{
    willSendResponse(requestContext: { contextValue: unknown; response: { body: ApolloResponseBody } }): Promise<void>;
  }>;
}

/**
 * Whether an error is still a `GraphQLError` instance, not its JSON.
 *
 * @param error - An entry of a response's `errors`.
 * @returns `true` for a `GraphQLError` instance.
 */
function isUnformatted(error: GraphQLFormattedError | GraphQLError): error is GraphQLError {
  return typeof (error as Partial<GraphQLError>).toJSON === 'function';
}

/**
 * An Apollo Server plugin that reports the denials `onDeny: 'filter'` held for each request.
 *
 * @returns The plugin, for Apollo Server's `plugins` array.
 *
 * @remarks
 * It calls {@link reportDenials} from `willSendResponse`, formatting the errors as Apollo formats its
 * own. A request with nothing held is left untouched, whatever the mode. Under incremental delivery the
 * plugin does not follow the stream, so a denial held for a deferred payload is silently masked.
 *
 * @example
 * ```ts
 * const server = new ApolloServer<Context>({
 *   schema: applyPermissions<Resolvers>(schema, permissions, { onDeny: 'filter' }),
 *   plugins: [reportDenialsPlugin()],
 * });
 * ```
 */
export function reportDenialsPlugin(): ReportDenialsApolloPlugin {
  return {
    async requestDidStart() {
      return {
        async willSendResponse({ contextValue, response }) {
          const { body } = response;
          if (body.kind !== 'single') {
            return;
          }
          const { singleResult } = body;
          // Apollo has already formatted its own errors here; the `GraphQLError`s added are formatted below.
          const reported = reportDenials(contextValue, singleResult as ExecutionResult);
          if (reported === singleResult) {
            return;
          }
          if (reported.errors) {
            singleResult.errors = reported.errors.map((error) => (isUnformatted(error) ? error.toJSON() : error));
          }
          if (reported.extensions) {
            singleResult.extensions = reported.extensions;
          }
        },
      };
    },
  };
}
