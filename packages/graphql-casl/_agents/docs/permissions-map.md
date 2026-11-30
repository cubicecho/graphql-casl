# The permissions map

How to bind rules to your context with `createCan`, write a `PermissionsMap`, pick the right kind of rule for each field, and which entry wins when several match.

- [Bind createCan](#bind-createcan)
- [Write the map](#write-the-map)
- [Pick a rule](#pick-a-rule)
- [Arguments are what the client claims](#arguments-are-what-the-client-claims)
- [Bare subject checks ignore conditions](#bare-subject-checks-ignore-conditions)
- [Combine rules](#combine-rules)
- [Precedence](#precedence)

## Bind createCan

```ts
// src/can.ts
import { createCan } from '@vantreeseba/graphql-casl';
import { type AppSubjectMap, defineAbilitiesFor, typed } from './abilities.js';

export type Context = { userId?: string; banned?: boolean };

export const canUser = createCan<Context, AppSubjectMap>(
  async (ctx) => defineAbilitiesFor(ctx.userId), // built once per context object
  (ctx) => ctx.userId != null, // false: "Not authenticated"
  typed, // needed for getSubjectData, onResult and fields
  { onUnconditionedSubject: 'throw' },
);
```

## Write the map

Keys are type names, then field names. A type may map to one rule for all its fields.

```ts
// src/permissions.ts
import { Actions, accept, deny, type PermissionsMap } from '@vantreeseba/graphql-casl';
import type { MutationUpdateNoteArgs, Resolvers } from './__generated__/resolvers.js';
import { Subject } from './abilities.js';
import { canUser } from './can.js';

export const permissions: PermissionsMap<Resolvers> = {
  Query: {
    note: canUser.onResult(Actions.read, Subject.Note),
    me: canUser(Actions.read, Subject.User),
  },
  Mutation: {
    requestMagicLink: accept, // public: no auth check at all
    deleteNotes: deny, // nobody, ever
    // builds the subject from the args; the return is checked against Note's fields
    updateNote: canUser(Actions.update, Subject.Note, (args: MutationUpdateNoteArgs) => ({
      userId: args.userId,
    })),
  },
  User: canUser.fields(Actions.read, Subject.User),
};
```

A failed authentication check throws `Not authenticated`; a failed ability check throws `Forbidden`.

## Pick a rule

| The field needs | Use |
| --- | --- |
| a check of the action and type, or of the arguments | `canUser(action, subject, getSubjectData?)` |
| conditions checked on the record the resolver loaded | `canUser.onResult(action, subject)`: queries only, and a list is all-or-nothing |
| each field of a type decided by the ability's field lists | `canUser.fields(action, subject)` on the type |
| any predicate on `(parent, args, ctx, info)` | `rule(check)`: return `true`, `false`, a message, or an `Error` |
| arguments narrowed to the rows the caller may touch | `scopeArgs` from [`/scoping`](entry-points.md#scoping) |
| argument validation with zod, valibot or another Standard Schema | `validateArgs(schema)` |
| to pass because the parent field already authorized the row | `granted(scope)`, with `grants(rule, scope)` on the parent field |
| nothing, or never | `accept`, `deny` |

Row-level filtering inside a resolver you write is not a rule: use [`accessibleBy`](guides.md).

## Arguments are what the client claims

A rule runs before the resolver and sees only `parent`, `args` and `context`. A condition built from `args.userId` checks what the client sent. If the resolver then looks up by `args.id` alone, a caller can pass their own `userId` with someone else's `id`.

In order of preference:

1. **Take no owner argument.** Root authorized reads at `viewer { notes }`, where the resolver reads `ctx.userId` and nothing else.
2. **Check the loaded record** with `canUser.onResult`, for a query field that takes an id. It refuses a root mutation field before the resolver runs, because the side effect would already have happened.
3. **Scope the lookup by the field the rule authorized**, which is the one for mutations:

```ts
import type { MutationResolvers } from './__generated__/resolvers.js';
import { db } from './db.js';

export const updateNote: MutationResolvers['updateNote'] = (_parent, args) =>
  // `userId` is the field the rule checked, so it has to be in the lookup too
  db.notes.update({ where: { id: args.id, userId: args.userId }, data: { title: args.title } });
```

Ownership enforced in the data layer (row-level security, a client scoped to the caller) holds on every path to the data, including ones the map forgot. These rules are defense in depth on top of it.

## Bare subject checks ignore conditions

`canUser('update', 'Note')` asks whether updating a Note is possible at all. With `can('update', 'Note', { userId })` in the ability, that passes for every caller with such a rule, whoever owns the note. By default `createCan` logs one warning per rule when this happens; `onUnconditionedSubject: 'throw'` makes it a denial, and `'allow'` is for a deliberate possibility check, such as a list whose rows the resolver filters. Neither notices when a `cannot` rule for the same action and subject is in play, so do not rely on the warning.

## Combine rules

`rule()`, `canUser(...)`, `canUser.fields(...)`, `granted`, `accept` and `deny` are checkable: `and` / `or` evaluate every operand in parallel, `chain` / `race` stop early, `not` inverts. Rules that decide by running the resolver (`onResult`, `scopeArgs`, `validateArgs`, `grants`, `wrap`, hand-written middleware) are not; passing one to a combinator throws when the map is built. Nest those with `wrap`, outermost first.

```ts
import { and, rule, validateArgs, wrap } from '@vantreeseba/graphql-casl';
import { z } from 'zod';
import { canUser, type Context } from './can.js';

const isNotBanned = rule((_parent, _args, ctx: Context) => !ctx.banned || 'Account suspended');

export const createNote = wrap(
  and(canUser('create', 'Note'), isNotBanned), // authorize first
  validateArgs(z.object({ title: z.string().trim().min(1) })), // the resolver gets the parsed args
);
```

## Precedence

Exactly one rule guards a field: the most specific entry, and entries never compose. For a `Note` that implements `Node`, from highest to lowest:

| Entry | Matches |
| --- | --- |
| `{ Note: { body: rule } }` | a named field of a named type |
| `{ Node: { body: rule } }` | a field the interface declares, on every implementor |
| `{ Note: { '*': rule } }` or `{ Note: rule }` | any field of a named type |
| `{ Node: { '*': rule } }` or `{ Node: rule }` | any field of any implementor (a union's `'*'` sits here) |
| `{ '*': { body: rule } }` | a named field of any type |
| `{ '*': { '*': rule } }` or `{ '*': rule }` | any field of any type |
| `fallbackRule` | everything else |

Two interfaces that both cover a field of one implementor are rejected until the implementor has its own entry. A union takes only `'*'`. Introspection types cannot be guarded.
