/** What a denied field resolves to, and how the denial is reported. */

import {
  type ExecutionResult,
  GraphQLError,
  type GraphQLOutputType,
  type GraphQLResolveInfo,
  isListType,
  isNonNullType,
  locatedError,
  responsePathAsArray,
} from 'graphql';
import { isWeakKey } from './internal.js';

/**
 * The `extensions.code` a denial carries under `onDeny: 'filter'`.
 *
 * @remarks
 * It is Apollo Router's code for a field its authorization directives removed from a query.
 */
export const UNAUTHORIZED_FIELD_OR_TYPE = 'UNAUTHORIZED_FIELD_OR_TYPE';

/**
 * The response extension {@link reportDenials} fills under `report: 'extensions'`, which is Apollo
 * Router's key too.
 */
export const AUTHORIZATION_ERRORS_EXTENSION = 'authorizationErrors';

/** What a denied field does: `DenialMode.Filter` is `'filter'`. See {@link ApplyPermissionsOptions.onDeny}. */
export const DenialMode = { Reject: 'reject', Filter: 'filter', Mask: 'mask' } as const;
export type DenialMode = (typeof DenialMode)[keyof typeof DenialMode];

/**
 * Where a filtered denial is reported: `DenialReport.Extensions` is `'extensions'`. See
 * {@link ApplyPermissionsOptions.report}.
 */
export const DenialReport = { Errors: 'errors', Extensions: 'extensions' } as const;
export type DenialReport = (typeof DenialReport)[keyof typeof DenialReport];

export type Mask = () => unknown;

// Shared instances, so `resolvePermissions` keeps one wrapper per rule and mask.
const MASK_NULL: Mask = () => null;
const MASK_LIST: Mask = () => [];

/**
 * Picks the value a denied field is masked with.
 *
 * @param fieldType - The field's declared type.
 * @returns A function producing `null` or a new `[]`, or `undefined` if the field cannot be masked.
 *
 * @remarks
 * A nullable field becomes `null` and a non-null list becomes `[]`. No value satisfies any other non-null
 * field, so it cannot be masked.
 */
export function maskFor(fieldType: GraphQLOutputType): Mask | undefined {
  if (!isNonNullType(fieldType)) {
    return MASK_NULL;
  }
  if (isListType(fieldType.ofType)) {
    return MASK_LIST;
  }
  return undefined;
}

/** Filtered denials the response itself could not carry, per request context. */
interface DenialRecord {
  report: DenialReport;
  errors: GraphQLError[];
}

const recorded = new WeakMap<object, DenialRecord>();

/**
 * Puts a denial under the standard code, unless it already names one.
 *
 * @param denial - The denial as the rule made it.
 * @returns The error to report.
 */
function standardized(denial: Error): Error {
  const extensions = (denial as { extensions?: unknown }).extensions;
  const own =
    typeof extensions === 'object' && extensions !== null ? (extensions as Record<string, unknown>) : undefined;
  if (typeof own?.code === 'string') {
    return denial;
  }
  return new GraphQLError(denial.message, {
    originalError: denial,
    extensions: { ...own, code: UNAUTHORIZED_FIELD_OR_TYPE },
  });
}

/**
 * Delivers a denial under `onDeny: 'filter'`: the field resolves to its mask and the denial is reported.
 *
 * @param denial - The denial to report.
 * @param mask - Produces the field's masked value.
 * @param report - Where the denial is reported.
 * @param context - The request context, which keys the record.
 * @param info - The field's resolve info, for the path.
 * @returns The masked value, or a rejection that carries the denial.
 *
 * @remarks
 * Under `report: 'errors'` a nullable field rejects, which GraphQL turns into `null` plus an error at its
 * path. Any other masked denial is held for {@link reportDenials}. It also rejects when the field has no
 * mask, or when the context is not an object and cannot key the record.
 */
export function deliver(
  denial: Error,
  mask: Mask | undefined,
  report: DenialReport,
  context: unknown,
  info: GraphQLResolveInfo,
): unknown {
  const error = standardized(denial);
  const isNulledByGraphQL = mask === MASK_NULL && report === DenialReport.Errors;
  const mustReject = !mask || isNulledByGraphQL || !isWeakKey(context);
  if (mustReject) {
    return Promise.reject(error);
  }
  let record = recorded.get(context);
  if (!record) {
    record = { report, errors: [] };
    recorded.set(context, record);
  }
  record.errors.push(locatedError(error, info.fieldNodes, responsePathAsArray(info.path)));
  return mask();
}

/**
 * Merges the denials `onDeny: 'filter'` held for a request into its execution result.
 *
 * @param context - The request's context value: the one the resolvers saw.
 * @param result - The execution result to report into.
 * @returns The result with the denials merged in, or `result` itself if there were none.
 *
 * @remarks
 * Under `applyPermissions`, call it from your server's response hook or straight after `execute`; the
 * `/envelop` and `/apollo` plugins call it for you. The denials land in `errors`, or in
 * `extensions.authorizationErrors` under `report: 'extensions'`. Each context is reported once.
 *
 * @example
 * ```ts
 * const result = reportDenials(contextValue, await execute({ schema, document, contextValue }));
 * ```
 */
export function reportDenials<TResult extends ExecutionResult>(context: unknown, result: TResult): TResult {
  if (!isWeakKey(context)) {
    return result;
  }
  const record = recorded.get(context);
  if (!record) {
    return result;
  }
  recorded.delete(context);
  if (record.report === DenialReport.Errors) {
    return { ...result, errors: [...(result.errors ?? []), ...record.errors] };
  }
  const existing = result.extensions?.[AUTHORIZATION_ERRORS_EXTENSION];
  const previous = Array.isArray(existing) ? existing : [];
  return {
    ...result,
    extensions: {
      ...result.extensions,
      [AUTHORIZATION_ERRORS_EXTENSION]: [...previous, ...record.errors.map((error) => error.toJSON())],
    },
  };
}
