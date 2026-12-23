/**
 * CASL action verbs and the minimal ability shape the rule layer depends on.
 *
 * @remarks
 * The concrete typed ability lives in `./graphqlAbility.js`
 * ({@link GraphQLAbility} / {@link createGraphQLAbility}).
 */

/** The CASL action verbs supported by this middleware. */
export type Action = 'create' | 'read' | 'update' | 'delete' | 'manage';

/** Every {@link Action}, by name: `Actions.read` autocompletes and is checked where the raw string is typed. */
export const Actions = {
  create: 'create',
  read: 'read',
  update: 'update',
  delete: 'delete',
  manage: 'manage',
} as const satisfies Record<Action, Action>;

const ACTION_VALUES: ReadonlySet<string> = new Set(Object.values(Actions));

/**
 * Whether a value is one of the {@link Action} verbs. Use it to narrow an
 * action read from outside the type system: a stored rule, a directive argument.
 *
 * @param value - The value to test.
 * @returns `true` when `value` is a member of {@link Actions}.
 */
export function isAction(value: unknown): value is Action {
  return typeof value === 'string' && ACTION_VALUES.has(value);
}

/**
 * Anything with a CASL-style `can` method, which is all the rule layer needs to check an action.
 *
 * @remarks
 * A typed {@link GraphQLAbility} satisfies it. The optional third argument is CASL's field-level check,
 * which `createCan(...).fields` uses.
 */
export type AbilityLike = {
  // biome-ignore lint/suspicious/noExplicitAny: subject is opaque to the rule layer; the action stays type-checked
  can(action: Action, subject: any, field?: string): boolean;
};
