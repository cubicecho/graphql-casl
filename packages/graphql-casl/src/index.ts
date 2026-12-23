/**
 * Generic CASL permissions middleware for GraphQL resolvers.
 *
 * @remarks
 * Everything here is schema-agnostic. Derive a {@link SubjectMap} from your generated `Resolvers` and
 * `ResolversTypes`, build abilities with {@link createGraphQLAbility}, bind them into rules with
 * {@link createCan}, and enforce a {@link PermissionsMap} with {@link applyPermissions}. Subjects are
 * detected by `__typename`.
 *
 * @packageDocumentation
 */

export type { AbilityLike, Action } from './ability.js';
export { Actions, isAction } from './ability.js';
export type { AccessibleFilter } from './accessibleBy.js';
export { accessibleBy } from './accessibleBy.js';
export type { ApplyPermissionsOptions, PermissionResolver } from './applyPermissions.js';
export { applyPermissions, resolvePermissions } from './applyPermissions.js';
export { and, chain, not, or, race, wrap } from './combinators.js';
export type {
  AdapterCore,
  FilterAdapter,
  LeafAdapter,
  LeafCondition,
  LeafOperator,
  SkeletonAdapter,
} from './conditions.js';
export type {
  BuildSubject,
  CanRuleOptions,
  CreateCanOptions,
  RequireCan,
  RequireCanBare,
  RequireCanFields,
  RequireCanOnResult,
} from './createCan.js';
export { createCan, UnconditionedSubjectMode } from './createCan.js';
export {
  AUTHORIZATION_ERRORS_EXTENSION,
  DenialMode,
  DenialReport,
  reportDenials,
  UNAUTHORIZED_FIELD_OR_TYPE,
} from './denials.js';
export type { FallbackError } from './errorControl.js';
export { granted, grants } from './grants.js';
export type {
  GraphQLAbilities,
  GraphQLAbility,
  GraphQLAbilityOptions,
  GraphQLRule,
} from './graphqlAbility.js';
export { buildGraphQLAbility, createGraphQLAbility } from './graphqlAbility.js';
export { validatePermissions } from './mapValidation.js';
export { PermissionsError } from './permissionsError.js';
export type {
  AnyResolvers,
  CacheKey,
  Check,
  CheckableRule,
  PermissionsMap,
  Rule,
  RuleOptions,
  RuleResult,
  Wildcard,
} from './rules.js';
export { accept, CacheMode, deny, isCheckableRule, rule, WILDCARD } from './rules.js';
export type { ArgsOf, ContextOf, ParentOf, SubjectMap, SubjectName } from './schemaTypes.js';
export { createSubjects, createTyped, type Subjects, subjectsOf } from './subjects.js';
export type {
  ArgumentIssue,
  StandardSchemaV1,
  ValidateArgsOptions,
  ValidatedArgs,
} from './validateArgs.js';
export { BAD_USER_INPUT, validateArgs } from './validateArgs.js';
export type { ValidateGraphQLRulesOptions } from './validateGraphQLRules.js';
export { validateGraphQLRules } from './validateGraphQLRules.js';
