/**
 * The schema walk behind {@link applyPermissions}: resolves a validated map into a per-field rule
 * lookup and binds it to the schema.
 */

import {
  defaultFieldResolver,
  type GraphQLFieldResolver,
  type GraphQLResolveInfo,
  type GraphQLSchema,
  isIntrospectionType,
  isObjectType,
} from 'graphql';
import { applyMiddleware, type IMiddlewareFieldMap, type IMiddlewareTypeMap } from 'graphql-middleware';
import {
  DenialMode,
  DenialReport,
  type Mask,
  maskFor,
  // The two below are named only by the option docs' `{@link}`s.
  type reportDenials,
  type UNAUTHORIZED_FIELD_OR_TYPE,
} from './denials.js';
import { type ErrorControl, type FallbackError, withErrorControl } from './errorControl.js';
import { getOrCreate } from './internal.js';
import { type AnyField, validated } from './mapValidation.js';
import { PermissionsError } from './permissionsError.js';
import { type RawPermissions, ruleForField } from './rulePrecedence.js';
import type { AnyResolvers, PermissionsMap, Rule } from './rules.js';

/**
 * Resolves `onDeny` from the key itself, the `maskDenials` shorthand, or the `strict` default.
 *
 * @param options - The options as passed.
 * @returns The mode in force.
 * @throws {@link PermissionsError} If the options contradict each other.
 * @internal
 */
export function denialModeOf(options: ApplyPermissionsOptions | undefined): DenialMode {
  const onDeny =
    options?.onDeny ??
    (options?.maskDenials ? DenialMode.Mask : options?.strict ? DenialMode.Filter : DenialMode.Reject);
  const problems: string[] = [];
  if (options?.maskDenials && onDeny !== DenialMode.Mask) {
    problems.push(`\`maskDenials: true\` is \`onDeny: 'mask'\`, which contradicts \`onDeny: '${onDeny}'\``);
  }
  if (options?.report !== undefined && onDeny !== DenialMode.Filter) {
    problems.push(`\`report\` only applies under \`onDeny: 'filter'\`, not \`'${onDeny}'\``);
  }
  if (problems.length > 0) {
    throw new PermissionsError(problems, 'the options contradict each other');
  }
  return onDeny;
}

/** Options for {@link applyPermissions}. */
export interface ApplyPermissionsOptions {
  /**
   * Rule for every field no map entry covers, wildcards included.
   *
   * @remarks
   * Without it, a type or field the map does not name is unguarded, so a field added later ships
   * unprotected. `fallbackRule: deny` guards every field the map leaves out. Introspection is never
   * guarded.
   */
  fallbackRule?: Rule;

  /**
   * Replaces the error thrown by a denial that did not name its own.
   *
   * @remarks
   * Pass a `GraphQLError` with `extensions.code`, a message, or a mapper that builds an error from the
   * field being guarded. A check that returned a string or an `Error`, and a CASL
   * `cannot(...).because(...)` reason, are kept.
   *
   * @example
   * ```ts
   * fallbackError: (_err, _parent, _args, _ctx, info) =>
   *   new GraphQLError(`Not authorized to read ${info.parentType.name}.${info.fieldName}`, {
   *     extensions: { code: 'FORBIDDEN' },
   *   }),
   * ```
   */
  fallbackError?: FallbackError;

  /**
   * Whether an error thrown by the *resolver* of a permitted field reaches the client unchanged.
   *
   * @defaultValue `true`, or `false` under {@link strict}
   *
   * @remarks
   * `false` replaces those errors with `fallbackError`, so an internal failure cannot leak through a
   * guarded field. It has no effect without a `fallbackError`.
   */
  allowExternalErrors?: boolean;

  /**
   * Whether an error raised *inside a rule* is rethrown untouched.
   *
   * @defaultValue `false`
   *
   * @remarks
   * A rule that breaks is not a denial, but `fallbackError` replaces its error all the same. `debug: true`
   * lets the original through; the field is still denied.
   */
  debug?: boolean;

  /**
   * What a denied field does.
   *
   * @defaultValue `'reject'`, or `'filter'` under {@link strict}
   *
   * @remarks
   * `'reject'` throws, and `'filter'` resolves the field to `null`, or `[]` for a non-null list, and reports
   * the denial under {@link UNAUTHORIZED_FIELD_OR_TYPE}, for which `applyPermissions` needs you to call
   * {@link reportDenials}. `'mask'` does the same without reporting it. Any other non-null field still
   * throws, and errors that are not denials always surface.
   */
  onDeny?: DenialMode;

  /**
   * Where a filtered denial is reported.
   *
   * @defaultValue `'errors'`
   *
   * @remarks
   * `'errors'` puts it in the response's `errors`. `'extensions'` lists every denial under
   * `extensions.authorizationErrors`, all through {@link reportDenials}. It is rejected alongside any
   * {@link onDeny} other than `'filter'`.
   */
  report?: DenialReport;

  /** Shorthand for `onDeny: 'mask'`. Setting the two to different things is rejected. */
  maskDenials?: boolean;

  /**
   * Whether to guard the schema you passed in, instead of a guarded copy.
   *
   * @defaultValue `false`
   *
   * @remarks
   * It skips the schema rebuild, which is the whole cost of applying; enforcement and per-request cost are
   * the same. The schema is **mutated** and returned, and guarding one that is already guarded in place
   * throws. `resolvePermissions` and the envelop plugin apply nothing, so they ignore it.
   */
  inPlace?: boolean;

  /**
   * Whether to use the defaults of 2.0: `onDeny: 'filter'` and `allowExternalErrors: false`.
   *
   * @defaultValue `false`
   *
   * @remarks
   * It changes defaults only: a key you pass still wins, and so does `maskDenials: true`.
   */
  strict?: boolean;

  /**
   * Switches enforcement off while keeping validation on, for tests that need the unguarded schema.
   *
   * @defaultValue `false`
   *
   * @remarks
   * A stale map still throws {@link PermissionsError}, and the schema comes back as you passed it, with or
   * without `inPlace`. Never wire it to an environment variable: a misconfigured deploy would ship with
   * every rule off.
   */
  disabled?: boolean;
}

/**
 * Looks up the rule guarding one field, already wrapped with the error-control options.
 *
 * @remarks
 * Returns `undefined` for a field left unguarded.
 */
export type PermissionResolver = (typeName: string, fieldName: string) => Rule | undefined;

/**
 * Resolves a {@link PermissionsMap} against a schema into a per-field lookup, without applying it to
 * anything.
 *
 * @typeParam TResolvers - Your generated `Resolvers` type.
 * @param schema - The schema the map is checked against.
 * @param permissions - The permissions map to resolve.
 * @param [options] - The {@link ApplyPermissionsOptions}.
 * @returns A lookup from type and field name to the rule guarding that field.
 * @throws {@link PermissionsError} If the map does not line up with the schema, or the options contradict each other.
 *
 * @remarks
 * Use it to enforce the map through another integration, with the same precedence, `fallbackRule`
 * coverage and error control as {@link applyPermissions}. Lookups are memoized, so calling it per
 * resolver call is cheap.
 *
 * @example
 * ```ts
 * const permissionFor = resolvePermissions<Resolvers>(schema, permissions);
 * const rule = permissionFor(info.parentType.name, info.fieldName);
 * return rule ? rule(resolver, root, args, context, info) : resolver(root, args, context, info);
 * ```
 */
export function resolvePermissions<TResolvers = AnyResolvers>(
  schema: GraphQLSchema,
  // Without `NoInfer`, TResolvers is inferred from the map being checked, and every real
  // field name is reported as unknown.
  permissions: PermissionsMap<NoInfer<TResolvers>>,
  options?: ApplyPermissionsOptions,
): PermissionResolver {
  const raw = permissions as RawPermissions;
  const supertypes = validated(schema, raw);

  const strict = options?.strict ?? false;
  const errorControl: ErrorControl = {
    fallbackError: options?.fallbackError,
    allowExternalErrors: options?.allowExternalErrors ?? !strict,
    debug: options?.debug ?? false,
    onDeny: denialModeOf(options),
    report: options?.report ?? DenialReport.Errors,
  };

  // A stale map or a contradictory option has already thrown; only the lookup guards nothing.
  if (options?.disabled) {
    return () => undefined;
  }

  const fallbackRule = options?.fallbackRule;
  const resolved = new Map<string, Rule | undefined>();

  // A wrapper depends only on its rule and mask, and a `fallbackRule` guards every field in the schema,
  // so one is kept per pair.
  const wrappers = new Map<Rule, Map<Mask | undefined, Rule>>();
  function wrapped(rule: Rule, mask: Mask | undefined): Rule {
    const byMask = getOrCreate(wrappers, rule, () => new Map());
    return getOrCreate(byMask, mask, () => withErrorControl(rule, errorControl, mask));
  }

  return (typeName, fieldName) => {
    const key = `${typeName}.${fieldName}`;
    const cached = resolved.get(key);
    if (cached !== undefined || resolved.has(key)) {
      return cached;
    }

    const type = schema.getTypeMap()[typeName];
    // Introspection is never guarded, and a non-object type has no field to guard.
    const isGuardable = isObjectType(type) && !isIntrospectionType(type);
    const field = isGuardable ? type.getFields()[fieldName] : undefined;
    const rule = field ? ruleForField(raw, typeName, fieldName, supertypes, fallbackRule) : undefined;
    const guard =
      rule && field
        ? wrapped(rule, errorControl.onDeny === DenialMode.Reject ? undefined : maskFor(field.type))
        : undefined;

    resolved.set(key, guard);
    return guard;
  };
}

/**
 * Resolves the map into the per-field middleware `graphql-middleware` consumes.
 *
 * @param schema - The schema.
 * @param permissionFor - Looks up the rule for a field.
 * @returns Type name to field name to middleware.
 *
 * @remarks
 * It walks the schema, because a wildcard or a `fallbackRule` can guard a field no map entry names.
 */
function resolveFieldRules(schema: GraphQLSchema, permissionFor: PermissionResolver): IMiddlewareTypeMap {
  const middleware: IMiddlewareTypeMap = {};

  for (const type of Object.values(schema.getTypeMap())) {
    const isUnguardable = !isObjectType(type) || isIntrospectionType(type);
    if (isUnguardable) {
      continue;
    }

    const fieldRules: IMiddlewareFieldMap = {};
    for (const fieldName of Object.keys(type.getFields())) {
      const rule = permissionFor(type.name, fieldName);
      if (rule) {
        fieldRules[fieldName] = rule;
      }
    }

    if (Object.keys(fieldRules).length > 0) {
      middleware[type.name] = fieldRules;
    }
  }

  return middleware;
}

/** Fields already guarded in place, across every schema. Guarding one twice would stack two rules on it. */
const guardedInPlace = new WeakSet<AnyField>();

/**
 * Wraps one field's resolver in a rule, the same way `graphql-middleware` does.
 *
 * @param resolver - The field's resolver.
 * @param rule - The rule guarding it.
 * @returns The guarded resolver.
 *
 * @remarks
 * The `resolve` handed to the rule defaults every argument to the current call, so a rule may call it
 * bare or with rewritten arguments.
 */
function wrapResolver(
  resolver: GraphQLFieldResolver<unknown, unknown>,
  rule: Rule,
): GraphQLFieldResolver<unknown, unknown> {
  return (parent, args, context, info) =>
    rule(
      (p = parent, a = args, c = context, i = info) =>
        resolver(p, a as Record<string, unknown>, c, i as GraphQLResolveInfo) as Promise<unknown>,
      parent,
      args,
      context,
      info,
    );
}

/**
 * Guards the schema's fields by replacing their resolvers in place.
 *
 * @param schema - The schema; its field definitions are mutated.
 * @param permissionFor - Looks up the rule for a field.
 * @returns The same schema.
 * @throws If a field is already guarded in place.
 *
 * @remarks
 * It wraps what `graphql-middleware` would: a field's own resolver if it has one, else a subscription
 * field's `subscribe`, else the default resolver.
 */
function guardInPlace(schema: GraphQLSchema, permissionFor: PermissionResolver): GraphQLSchema {
  for (const type of Object.values(schema.getTypeMap())) {
    const isUnguardable = !isObjectType(type) || isIntrospectionType(type);
    if (isUnguardable) {
      continue;
    }

    for (const field of Object.values(type.getFields())) {
      const rule = permissionFor(type.name, field.name);
      if (!rule) {
        continue;
      }
      if (guardedInPlace.has(field)) {
        throw new Error(
          `graphql-casl: \`${type.name}.${field.name}\` is already guarded. ` +
            '`applyPermissions` with `inPlace: true` mutates the schema, so apply it once per ' +
            'schema — or drop `inPlace` to get a guarded copy each time.',
        );
      }
      guardedInPlace.add(field);

      if (field.resolve && field.resolve !== defaultFieldResolver) {
        field.resolve = wrapResolver(field.resolve, rule);
      } else if (field.subscribe) {
        field.subscribe = wrapResolver(field.subscribe, rule);
      } else {
        field.resolve = wrapResolver(defaultFieldResolver, rule);
      }
    }
  }
  return schema;
}

/**
 * Applies a {@link PermissionsMap} to an executable schema via `graphql-middleware`.
 *
 * @typeParam TResolvers - Your generated `Resolvers` type.
 * @param schema - The executable schema to guard.
 * @param permissions - The permissions map to enforce.
 * @param [options] - The {@link ApplyPermissionsOptions}.
 * @returns A guarded copy of the schema, or the same schema with `inPlace` or `disabled`.
 * @throws {@link PermissionsError} If the map does not line up with the schema, or the options contradict each other.
 *
 * @remarks
 * The map is validated against the schema first, and every problem is listed in one error. Types and
 * fields it does not name are left unguarded unless {@link ApplyPermissionsOptions.fallbackRule} is set.
 * See {@link PermissionsMap} for which entry guards a field when several match.
 *
 * @example
 * ```ts
 * const schema = applyPermissions<Resolvers>(makeExecutableSchema({ typeDefs, resolvers }), permissions);
 * ```
 */
export function applyPermissions<TResolvers = AnyResolvers>(
  schema: GraphQLSchema,
  // Without `NoInfer`, TResolvers is inferred from the map being checked, and every real
  // field name is reported as unknown.
  permissions: PermissionsMap<NoInfer<TResolvers>>,
  options?: ApplyPermissionsOptions,
): GraphQLSchema {
  const permissionFor = resolvePermissions(schema, permissions, options);
  // Validated above; the schema goes back untouched, with or without `inPlace`.
  if (options?.disabled) {
    return schema;
  }
  if (options?.inPlace) {
    return guardInPlace(schema, permissionFor);
  }
  return applyMiddleware(schema, resolveFieldRules(schema, permissionFor));
}
