/**
 * Which rule of a permissions map guards a field.
 *
 * @remarks
 * A map entry can name a field, a type, an interface or union the type belongs to, or a wildcard, and
 * exactly one of them applies. See `PermissionsMap` for the order.
 */

import {
  type GraphQLAbstractType,
  type GraphQLInterfaceType,
  type GraphQLObjectType,
  type GraphQLSchema,
  isAbstractType,
  isUnionType,
} from 'graphql';
import { getOrCreate } from './internal.js';
import { type Rule, WILDCARD } from './rules.js';

/** The permissions map with its compile-time typing erased, for the walk. */
export type RawPermissions = Record<string, Rule | Record<string, Rule | undefined> | undefined>;

/**
 * Whether a map value is a rule, not a per-field entry.
 *
 * @param value - The map value.
 * @returns `true` for a function.
 */
export function isRule(value: unknown): value is Rule {
  return typeof value === 'function';
}

/**
 * Reads a map entry the consumer wrote, never one inherited from `Object.prototype`.
 * A type or field may be named `constructor` or `toString`.
 *
 * @typeParam T - The entry type.
 * @param entries - The permissions map, or one type's entry in it.
 * @param key - The type name, the field name, or the wildcard.
 * @returns The entry, or `undefined` when the map has none.
 */
export function ownEntry<T>(entries: Readonly<Record<string, T>>, key: string): T | undefined {
  // biome-ignore lint/suspicious/noPrototypeBuiltins: the compile target, ES2020, has no Object.hasOwn
  return Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : undefined;
}

/**
 * The object types an abstract type stands for: an interface's implementors, direct or not, or a
 * union's members.
 *
 * @param schema - The schema.
 * @param abstract - The interface or union.
 * @returns Its concrete object types.
 */
export function possibleTypesOf(schema: GraphQLSchema, abstract: GraphQLAbstractType): GraphQLObjectType[] {
  if (isUnionType(abstract)) {
    return [...abstract.getTypes()];
  }
  const objects = new Set<GraphQLObjectType>();
  const seen = new Set<GraphQLInterfaceType>();
  const visit = (iface: GraphQLInterfaceType): void => {
    if (seen.has(iface)) {
      return;
    }
    seen.add(iface);
    const implementations = schema.getImplementations(iface);
    for (const object of implementations.objects) {
      objects.add(object);
    }
    for (const sub of implementations.interfaces) {
      visit(sub);
    }
  };
  visit(abstract);
  return [...objects];
}

/**
 * Object type name to the interface and union entries that cover it, in map order.
 *
 * @remarks
 * Only types under at least one such entry are listed.
 */
export type Supertypes = ReadonlyMap<string, readonly string[]>;

/**
 * Finds, for each object type, the abstract entries of the map that cover it.
 *
 * @param schema - The schema.
 * @param permissions - The permissions map.
 * @returns Object type name to covering entry names, in map order.
 */
export function supertypesOf(schema: GraphQLSchema, permissions: RawPermissions): Supertypes {
  const supertypes = new Map<string, string[]>();
  for (const [typeName, entry] of Object.entries(permissions)) {
    if (entry == null) {
      continue;
    }
    const type = schema.getType(typeName);
    const isAbstract = type !== undefined && isAbstractType(type);
    if (!isAbstract) {
      continue;
    }
    for (const object of possibleTypesOf(schema, type)) {
      getOrCreate(supertypes, object.name, () => []).push(typeName);
    }
  }
  return supertypes;
}

/**
 * Reads a rule out of a map entry, tolerating the type-level-`Rule` shorthand.
 *
 * @param entry - A type's map entry.
 * @param fieldName - The field name, or the wildcard.
 * @returns The rule, or `undefined` when the entry has none for that key.
 */
export function fieldRuleOf(
  entry: Rule | Record<string, Rule | undefined> | undefined,
  fieldName: string,
): Rule | undefined {
  if (entry === undefined) {
    return undefined;
  }
  // `{ Note: rule }` is shorthand for `{ Note: { '*': rule } }`.
  if (isRule(entry)) {
    return fieldName === WILDCARD ? entry : undefined;
  }
  const rule = ownEntry(entry, fieldName);
  return isRule(rule) ? rule : undefined;
}

/**
 * The rule that the interfaces and unions an object type belongs to give one of its field keys.
 *
 * @param permissions - The permissions map.
 * @param abstracts - The abstract entries covering the type.
 * @param fieldName - The field name, or the wildcard.
 * @returns The inherited rule, or `undefined`.
 *
 * @remarks
 * Validation rejects a map where two of them disagree, so the first one found is the only one.
 */
function inheritedRuleOf(
  permissions: RawPermissions,
  abstracts: readonly string[] | undefined,
  fieldName: string,
): Rule | undefined {
  if (!abstracts) {
    return undefined;
  }
  for (const name of abstracts) {
    const rule = fieldRuleOf(ownEntry(permissions, name), fieldName);
    if (rule) {
      return rule;
    }
  }
  return undefined;
}

/**
 * The single rule guarding one field, or `undefined` to leave it unguarded.
 *
 * @param permissions - The permissions map.
 * @param typeName - The object type.
 * @param fieldName - The field.
 * @param supertypes - Each object type's covering abstract entries.
 * @param fallbackRule - The rule for fields nothing else covers.
 * @returns The rule, by precedence.
 *
 * @remarks
 * Rules never compose: the most specific entry wins. The order of the lookups below is the precedence
 * table in {@link PermissionsMap}.
 */
export function ruleForField(
  permissions: RawPermissions,
  typeName: string,
  fieldName: string,
  supertypes: Supertypes,
  fallbackRule: Rule | undefined,
): Rule | undefined {
  const named = ownEntry(permissions, typeName);
  const abstracts = supertypes.get(typeName);
  const wild = ownEntry(permissions, WILDCARD);
  return (
    fieldRuleOf(named, fieldName) ??
    inheritedRuleOf(permissions, abstracts, fieldName) ??
    fieldRuleOf(named, WILDCARD) ??
    inheritedRuleOf(permissions, abstracts, WILDCARD) ??
    fieldRuleOf(wild, fieldName) ??
    fieldRuleOf(wild, WILDCARD) ??
    fallbackRule
  );
}
