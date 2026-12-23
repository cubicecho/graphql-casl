/**
 * Checks stored ability rules against the schema, as `validatePermissions` checks the map.
 *
 * @remarks
 * `buildGraphQLAbility` accepts any rule, and a stale one fails silently: a condition on a renamed field
 * never matches, and a subject that no longer exists is never asked about.
 */

import {
  type GraphQLField,
  type GraphQLInterfaceType,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLSchema,
  getNamedType,
  isInterfaceType,
  isIntrospectionType,
  isObjectType,
  isUnionType,
} from 'graphql';
import { Actions, isAction } from './ability.js';
import { LEAF_OPERATORS } from './conditions.js';
import { describeKind, PermissionsError } from './permissionsError.js';

/** Options for {@link validateGraphQLRules}. */
export interface ValidateGraphQLRulesOptions {
  /**
   * Whether a condition's field names are checked against the subject type.
   *
   * @defaultValue `'schema'`
   *
   * @remarks
   * `'schema'` requires every path in `conditions` to name a field, along the whole dotted path. `'none'`
   * checks only the operators and lets any field name through, for subjects that are database models with
   * columns the schema does not expose. Subjects and `fields` are always checked.
   */
  readonly conditionFields?: 'schema' | 'none';

  /**
   * Which condition operators a rule may use.
   *
   * @defaultValue `'matcher'`
   *
   * @remarks
   * `'matcher'` accepts every operator CASL's matcher knows. `'leaf'` accepts only those a leaf filter
   * adapter is handed, so it also reports `$not`, `$mod` and `$options`; use it when `accessibleBy` or
   * `scopeArgs` folds the rules with a leaf adapter. Conditions under an `$elemMatch` are not held to the
   * shorter list.
   */
  readonly operators?: 'matcher' | 'leaf';
}

/** The parts of a raw CASL rule this walk looks at, typing erased. */
interface RawRule {
  readonly action?: unknown;
  readonly subject?: unknown;
  readonly fields?: unknown;
  readonly conditions?: unknown;
  readonly inverted?: unknown;
  readonly reason?: unknown;
}

/** A type whose fields a condition path can descend into. */
type Composite = GraphQLObjectType | GraphQLInterfaceType;

/**
 * Whether a condition path can descend into a type.
 *
 * @param type - The type to test.
 * @returns `true` for an object type or an interface.
 */
function isComposite(type: GraphQLNamedType): type is Composite {
  return isObjectType(type) || isInterfaceType(type);
}

/** The operators CASL's `mongoQueryMatcher` accepts on a single field. */
const FIELD_OPERATORS: ReadonlySet<string> = new Set([
  '$eq',
  '$ne',
  '$lt',
  '$lte',
  '$gt',
  '$gte',
  '$in',
  '$nin',
  '$all',
  '$size',
  '$regex',
  '$options',
  '$elemMatch',
  '$exists',
  '$mod',
  '$not',
]);

/** The operators it accepts at the top level of a condition object. */
const GROUP_OPERATORS: ReadonlySet<string> = new Set(['$and', '$or', '$nor']);

const ACTION_NAMES = Object.values(Actions);

/** The values of {@link ValidateGraphQLRulesOptions.conditionFields}. */
const ConditionFields = { Schema: 'schema', None: 'none' } as const;

/** The values of {@link ValidateGraphQLRulesOptions.operators}. */
const ConditionOperators = { Matcher: 'matcher', Leaf: 'leaf' } as const;

/** The condition checks the options ask for, resolved to their defaults. */
interface ConditionChecks {
  /** Whether condition paths are checked against the schema. */
  readonly paths: boolean;
  /** Whether only the operators a leaf adapter translates are accepted. */
  readonly leafOnly: boolean;
}

/**
 * Checks stored {@link GraphQLRule}s against a schema.
 *
 * @param schema - The schema the rules are checked against.
 * @param rules - The stored rules, as loaded.
 * @param [options] - The {@link ValidateGraphQLRulesOptions}.
 * @throws {@link PermissionsError} If any rule could not do what it says; it lists *every* problem.
 *
 * @remarks
 * Per rule it checks the shape, the action, the subject, the `fields`, and the operators and field names
 * in `conditions`. Condition *values* are not checked. Call it where the rules are loaded, and in a test.
 *
 * @example
 * ```ts
 * const rules: GraphQLRule<AppSubjectMap>[] = await db.loadPermissionRules();
 * validateGraphQLRules(schema, rules); // throws PermissionsError on drift
 * const ability = buildGraphQLAbility<AppSubjectMap>(rules);
 * ```
 */
export function validateGraphQLRules(
  schema: GraphQLSchema,
  rules: readonly unknown[],
  options?: ValidateGraphQLRulesOptions,
): void {
  const checks: ConditionChecks = {
    paths: (options?.conditionFields ?? ConditionFields.Schema) === ConditionFields.Schema,
    leafOnly: (options?.operators ?? ConditionOperators.Matcher) === ConditionOperators.Leaf,
  };
  const problems: string[] = [];
  for (const [index, rule] of rules.entries()) {
    collectRuleProblems(schema, rule, index, checks, problems);
  }
  if (problems.length > 0) {
    throw new PermissionsError(problems, 'the ability rules do not match the schema');
  }
}

/**
 * Checks one stored rule and appends what is wrong with it.
 *
 * @param schema - The schema.
 * @param raw - The rule as stored.
 * @param index - Its position, for the label.
 * @param checks - Which condition checks to run.
 * @param problems - Appended to.
 */
function collectRuleProblems(
  schema: GraphQLSchema,
  raw: unknown,
  index: number,
  checks: ConditionChecks,
  problems: string[],
): void {
  if (!isPlainObject(raw)) {
    problems.push(`Rule ${index} is ${describeValue(raw)}, not an object.`);
    return;
  }
  const rule = raw as RawRule;
  const label = labelOf(rule, index);

  for (const action of stringList(rule.action, 'action', label, problems) ?? []) {
    if (!isAction(action)) {
      problems.push(
        `${label}: action \`${action}\` is not one of ${ACTION_NAMES.map((name) => `\`${name}\``).join(', ')}.`,
      );
    }
  }

  // The object types the rule is about; `'all'` contributes nothing to check
  // fields against, and a subject that failed is already reported.
  const subjects: Composite[] = [];
  for (const subject of stringList(rule.subject, 'subject', label, problems) ?? []) {
    if (subject === 'all') {
      continue;
    }
    const type = subjectType(schema, subject, label, problems);
    if (type) {
      subjects.push(type);
    }
  }

  if (rule.fields !== undefined) {
    for (const field of stringList(rule.fields, 'fields', label, problems) ?? []) {
      // `createMongoAbility` matches fields by pattern, so `address.*` is legal.
      const [head = ''] = field.split('.');
      if (head.includes('*')) {
        continue;
      }
      for (const type of subjects) {
        const isField = head in type.getFields();
        if (!isField) {
          problems.push(`${label}: field \`${field}\` is not a field of \`${type.name}\`.`);
        }
      }
    }
  }

  if (rule.conditions !== undefined) {
    if (!isPlainObject(rule.conditions)) {
      problems.push(`${label}: \`conditions\` is ${describeValue(rule.conditions)}, not an object.`);
    } else {
      walkConditions(rule.conditions, checks.paths ? subjects : undefined, checks.leafOnly, label, problems);
    }
  }

  if (rule.inverted !== undefined && typeof rule.inverted !== 'boolean') {
    problems.push(
      `${label}: \`inverted\` is ${describeValue(rule.inverted)}, not a boolean. ` +
        'CASL reads any truthy value as a denial.',
    );
  }
  if (rule.reason !== undefined && typeof rule.reason !== 'string') {
    problems.push(`${label}: \`reason\` is ${describeValue(rule.reason)}, not a string.`);
  }
}

/**
 * Resolves a subject name to the object type it names, reporting why it cannot be a subject otherwise.
 *
 * @param schema - The schema.
 * @param name - The subject name.
 * @param label - The rule's label.
 * @param problems - Appended to.
 * @returns The type, or `undefined` after reporting.
 */
function subjectType(schema: GraphQLSchema, name: string, label: string, problems: string[]): Composite | undefined {
  const type: GraphQLNamedType | undefined = schema.getType(name);
  if (!type) {
    problems.push(`${label}: subject \`${name}\` is not a type in the schema.`);
    return undefined;
  }
  if (isIntrospectionType(type)) {
    problems.push(`${label}: subject \`${name}\` is an introspection type and cannot be a subject.`);
    return undefined;
  }
  if (type === schema.getQueryType() || type === schema.getMutationType() || type === schema.getSubscriptionType()) {
    problems.push(`${label}: subject \`${name}\` is a root operation type, not a subject.`);
    return undefined;
  }
  if (isObjectType(type)) {
    return type;
  }
  const hint =
    isInterfaceType(type) || isUnionType(type)
      ? ' Subjects are detected by `__typename`, which is always a concrete object type, so this rule would never match a tagged object — attach it to each implementing type instead.'
      : '';
  problems.push(`${label}: subject \`${name}\` is ${describeKind(type)}, not an object type.${hint}`);
  return undefined;
}

/**
 * Checks one condition object, an implicit AND over its keys.
 *
 * @param conditions - The condition object.
 * @param types - The subject types, or `undefined` to skip path checks.
 * @param leafOnly - Whether only a leaf adapter's operators are accepted.
 * @param label - The rule's label.
 * @param problems - Appended to.
 */
function walkConditions(
  conditions: object,
  types: readonly Composite[] | undefined,
  leafOnly: boolean,
  label: string,
  problems: string[],
): void {
  for (const [key, value] of Object.entries(conditions)) {
    if (GROUP_OPERATORS.has(key)) {
      if (!Array.isArray(value)) {
        problems.push(`${label}: \`${key}\` must be an array of conditions, not ${describeValue(value)}.`);
        continue;
      }
      value.forEach((member, i) => {
        if (isPlainObject(member)) {
          walkConditions(member, types, leafOnly, label, problems);
        } else {
          problems.push(`${label}: \`${key}[${i}]\` is ${describeValue(member)}, not a condition object.`);
        }
      });
      continue;
    }
    if (key.startsWith('$')) {
      problems.push(
        `${label}: \`${key}\` is not an operator CASL supports at the top level of a condition (only \`$and\`, \`$or\` and \`$nor\` are).`,
      );
      continue;
    }
    const leaves = types ? resolvePath(key, types, label, problems) : undefined;
    checkOperators(key, value, leaves, leafOnly, label, problems);
  }
}

/**
 * Follows a dotted path from each subject type, reporting the first segment that is not a field.
 *
 * @param path - The dotted field path.
 * @param types - The types the path starts from.
 * @param label - The rule's label.
 * @param problems - Appended to.
 * @returns The types the path ends on, or `undefined` when nothing further can be checked.
 *
 * @remarks
 * The rest of the path is accepted at a type with no fields to look inside: a scalar, an enum or a union.
 */
function resolvePath(
  path: string,
  types: readonly Composite[],
  label: string,
  problems: string[],
): readonly Composite[] | undefined {
  const segments = path.split('.');
  const leaves: Composite[] = [];
  let ok = true;

  for (const type of types) {
    let current: GraphQLNamedType = type;
    for (const [i, segment] of segments.entries()) {
      if (!isComposite(current)) {
        break;
      }
      const field: GraphQLField<unknown, unknown> | undefined = current.getFields()[segment];
      if (!field) {
        ok = false;
        problems.push(
          i === 0
            ? `${label}: condition field \`${segment}\` is not a field of \`${current.name}\`.`
            : `${label}: condition path \`${path}\`: \`${current.name}\` has no field \`${segment}\`.`,
        );
        break;
      }
      current = getNamedType(field.type);
    }
    if (isComposite(current)) {
      leaves.push(current);
    }
  }

  return ok && leaves.length > 0 ? leaves : undefined;
}

/**
 * Checks one `field: value` entry, whose value is a set of operators or a bare equality.
 *
 * @param path - The field path, for the message.
 * @param value - The right-hand side.
 * @param leaves - The types at the end of the path.
 * @param leafOnly - Whether only a leaf adapter's operators are accepted.
 * @param label - The rule's label.
 * @param problems - Appended to.
 */
function checkOperators(
  path: string,
  value: unknown,
  leaves: readonly Composite[] | undefined,
  leafOnly: boolean,
  label: string,
  problems: string[],
): void {
  if (!isPlainObject(value)) {
    return;
  }
  const entries = Object.entries(value);
  const dollars = entries.filter(([key]) => key.startsWith('$'));
  if (dollars.length === 0) {
    return;
  }
  if (dollars.length !== entries.length) {
    const plain = entries.find(([key]) => !key.startsWith('$'))?.[0];
    problems.push(
      `${label}: condition \`${path}\` mixes operators with plain keys (\`${plain}\` alongside \`${dollars[0]?.[0]}\`).`,
    );
    return;
  }
  for (const [operator, operand] of entries) {
    const isUntranslatable = leafOnly && !LEAF_OPERATORS.has(operator);
    if (!FIELD_OPERATORS.has(operator)) {
      problems.push(`${label}: \`${operator}\` on \`${path}\` is not a condition operator CASL supports.`);
    } else if (isUntranslatable) {
      problems.push(
        `${label}: \`${operator}\` on \`${path}\` is an operator CASL supports, but a leaf filter adapter cannot translate it.`,
      );
    } else if (operator === '$not') {
      checkOperators(path, operand, leaves, leafOnly, label, problems);
    } else if (operator === '$elemMatch') {
      if (isPlainObject(operand)) {
        // A leaf adapter receives this operand as written, so its shorter operator list does not apply.
        walkConditions(operand, leaves, false, label, problems);
      } else {
        problems.push(
          `${label}: \`$elemMatch\` on \`${path}\` must be a condition object, not ${describeValue(operand)}.`,
        );
      }
    }
  }
}

/**
 * Reads `action`, `subject` or `fields`, each a string or an array of strings, as a list.
 *
 * @param value - The property's value.
 * @param property - Its name, for the message.
 * @param label - The rule's label.
 * @param problems - Appended to.
 * @returns The list, or `undefined` after reporting.
 */
function stringList(
  value: unknown,
  property: string,
  label: string,
  problems: string[],
): readonly string[] | undefined {
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    if (value.length > 0) {
      return value;
    }
    problems.push(`${label}: \`${property}\` is an empty array.`);
    return undefined;
  }
  const what = Array.isArray(value) ? 'an array with a non-string item' : describeValue(value);
  problems.push(
    value === undefined
      ? `${label} has no \`${property}\`.`
      : `${label}: \`${property}\` is ${what}, not a string or array of strings.`,
  );
  return undefined;
}

/**
 * Names a rule for a problem message: its index, action and subject, or its index alone.
 *
 * @param rule - The stored rule.
 * @param index - Its position.
 * @returns The label.
 */
function labelOf(rule: RawRule, index: number): string {
  const actions = quietStringList(rule.action);
  const subjects = quietStringList(rule.subject);
  if (!actions || !subjects) {
    return `Rule ${index}`;
  }
  const quote = (names: readonly string[]) => names.map((name) => `\`${name}\``).join(', ');
  return `Rule ${index} (${quote(actions)} on ${quote(subjects)})`;
}

/**
 * Reads a string or a non-empty array of strings as a list, without reporting.
 *
 * @param value - The property's value.
 * @returns The list, or `undefined` when it is neither.
 */
function quietStringList(value: unknown): readonly string[] | undefined {
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string')) {
    return value;
  }
  return undefined;
}

/**
 * Whether a value is an object that is not an array.
 *
 * @param value - The value to test.
 * @returns `true` for a non-null, non-array object.
 */
function isPlainObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Names a value for an error message: `null`, `an array`, `the string "x"`, `a number`.
 *
 * @param value - The value to name.
 * @returns The phrase.
 */
function describeValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'an array';
  }
  if (typeof value === 'string') {
    return `the string ${JSON.stringify(value)}`;
  }
  if (typeof value === 'object') {
    return 'an object';
  }
  return `a ${typeof value}`;
}
