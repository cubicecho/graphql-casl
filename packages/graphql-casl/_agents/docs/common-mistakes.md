# Common mistakes

Mistakes that type-check and run, with what happens and the fix. The first section lists the ones that leave data open.

- [Leaving fields or rows open](#leaving-fields-or-rows-open)
- [Errors and responses](#errors-and-responses)
- [Wiring](#wiring)

## Leaving fields or rows open

### Treating `accessibleBy`'s `null` as no filter

`null` means the caller may read nothing. `findMany({ where: filter ?? undefined })` returns every row. `{}` is the value for "no restriction".

```ts
import { accessibleBy } from '@vantreeseba/graphql-casl';
import { defineAbilitiesFor } from './abilities.js';
import { db } from './db.js';

export function readableNotes(userId: string) {
  const filter = accessibleBy(defineAbilitiesFor(userId), 'read', 'Note');
  return filter === null ? [] : db.notes.find(filter);
}
```

### Expecting the map to cover the schema

Types and fields the map does not name are not guarded. Pass `fallbackRule: deny` to `applyPermissions`, then add entries for object types as well as root fields.

### Omitting `getSubjectData` on a conditioned subject

`canUser('update', 'Note')` ignores the conditions of `can('update', 'Note', { userId })`, so it allows a caller to update anyone's note. It only logs a warning. Set `onUnconditionedSubject: 'throw'` on `createCan`.

### Trusting an owner argument

A condition built from `args.ownerId` passes when the client sends its own id, and the resolver may then load another user's record by `args.id`. Use `canUser.onResult`, or put the authorized field in the lookup. See [the permissions map](permissions-map.md#arguments-are-what-the-client-claims).

### Expecting a field entry to add to the type's rule

Entries never compose. In `{ Note: { '*': isOwner, title: accept } }`, `title` is public. Repeat the type's rule: `title: and(isOwner, other)`.

### Expecting a subscription to be refused at `subscribe`

Under `applyPermissions`, a subscription's rule runs once, at `subscribe`, only while the field has no custom `resolve`. With one, it moves to `resolve`: a refused caller still opens the stream, the setup still runs, and each event is refused instead. Under `useGraphQLCasl` the rule always runs on `resolve`. Check inside `subscribe` as well:

```ts
import { GraphQLError } from 'graphql';
import type { Context } from './can.js';
import { noteEvents } from './events.js';

export const noteChanged = {
  subscribe: (_parent: unknown, _args: unknown, ctx: Context) => {
    if (!ctx.userId) {
      throw new GraphQLError('Not authenticated');
    }
    return noteEvents();
  },
  resolve: (event: { note: unknown }) => event.note,
};
```

### Assuming `scopeArgs` covers what it returns

It rewrites one field's arguments. A relation field below it (`Note.author`, `User.notes`) resolves on its own path and needs its own rule. The injected filter also skips GraphQL's input coercion, so a filter in the wrong dialect is not rejected and may be ignored: test it against the real resolver. It is not a gate for anything else, so pair it with `fallbackRule`.

### Wiring `disabled` to an environment variable

`disabled: true` turns every rule off without a message. Set it only in test code.

## Errors and responses

### Expecting resolver errors to be masked

`allowExternalErrors` defaults to `true`, so a database message reaches the client. `false`, or `strict: true`, masks it only when there is a `fallbackError` to put in its place:

```ts
import { applyPermissions } from '@vantreeseba/graphql-casl';
import { permissions } from './permissions.js';
import { baseSchema } from './schema.js';

export const schema = applyPermissions(baseSchema, permissions, {
  strict: true,
  fallbackError: 'Not authorized', // without this, strict masks no resolver error
});
```

The same goes for a rule that throws: without `fallbackError` its message reaches the client.

### Using `onDeny: 'filter'` without `reportDenials`

A denied non-null list becomes `[]` with nothing in `errors`. Outside `/envelop` and `/apollo`, call `reportDenials(contextValue, result)`. The context must be an object, one per request; without one the denial rejects instead.

### Using `onResult` on a mutation

Every call to the field fails, before the resolver runs, with an error saying `onResult` cannot guard a mutation field. Check the arguments with `canUser(action, subject, getSubjectData)`.

### Using `onResult` on a subscription without a `resolve`

The rule runs at `subscribe`, which returns a stream and no record, so every call fails with an error saying `onResult` cannot check a stream. Give the field a `resolve`, or put the rule on the fields of the event's type.

### Returning nothing from a check

`rule((_p, _a, ctx) => ctx.user?.isAdmin)` denies when the value is `undefined`, with `Forbidden`. Any other truthy value that is not a string or `Error` allows; a string denies with that string as the message, so never return a truthy string to mean yes.

## Wiring

### Enforcing one map twice

`useGraphQLCasl` on a schema already guarded by `applyPermissions` runs every rule twice. Use one.

### Building the ability with plain CASL

`createMongoAbility` and `AbilityBuilder` do not read `__typename`, so checks on `typed(...)` objects deny. Build with `createGraphQLAbility` or `buildGraphQLAbility`.

### Combining a rule that needs the resolver

`or(canUser.onResult(...), isAdmin)` throws when the map is built, as do `scopeArgs`, `validateArgs`, `grants` and `wrap` in any combinator. Nest with `wrap`.

### `cache: 'strict'` on a check that reads `info.fieldName`

The key is the parent and the arguments, so the first field's answer is reused for the others. Use the default, or a key function: `cache: (parent, _args, _ctx, info) => ...`.

### Listing subjects from `subjectsOf`

The namespace is a `Proxy`: `Object.keys(Subject)` is `[]`. Use property access only. `createSubjects`, which takes a list, is deprecated.
