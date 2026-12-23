/** The error a mismatch with the schema is reported as, and the wording the validators share. */

import {
  type GraphQLNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isScalarType,
  isUnionType,
} from 'graphql';

/**
 * Thrown when a permissions map or a set of stored ability rules does not line up with the schema.
 *
 * @remarks
 * {@link applyPermissions}, {@link validatePermissions} and {@link validateGraphQLRules} throw it. It
 * reports *every* problem at once, in {@link problems}.
 */
export class PermissionsError extends Error {
  /** Every problem found, one message per offending type, field or rule. */
  readonly problems: readonly string[];

  /**
   * Builds the message from the heading and one line per problem.
   *
   * @param problems - Every problem found.
   * @param [heading] - What failed to line up, as the message's first line.
   */
  constructor(problems: readonly string[], heading = 'the permissions map does not match the schema') {
    super(`graphql-casl: ${heading}.\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    this.name = 'PermissionsError';
    this.problems = problems;
  }
}

/**
 * Names a type's kind for an error message.
 *
 * @param type - The type to name.
 * @returns A phrase such as `an enum type`.
 */
export function describeKind(type: GraphQLNamedType): string {
  if (isInterfaceType(type)) {
    return 'an interface type';
  }
  if (isUnionType(type)) {
    return 'a union type';
  }
  if (isScalarType(type)) {
    return 'a scalar type';
  }
  if (isEnumType(type)) {
    return 'an enum type';
  }
  if (isInputObjectType(type)) {
    return 'an input object type';
  }
  return 'not an object type';
}
