# Abilities, subjects and conditions

An ability says what one caller may do; this page covers building one typed against your schema, how objects are recognised as subjects, what conditions may hold, and storing rules.

## Build an ability

`createGraphQLAbility<AppSubjectMap>()` returns a CASL `AbilityBuilder` whose conditions are checked against each subject's fields. Its `build()` wires `__typename` detection.

```ts
// src/abilities.ts
import {
  Actions,
  createGraphQLAbility,
  createTyped,
  type GraphQLAbility,
  type SubjectMap,
  subjectsOf,
} from '@vantreeseba/graphql-casl';
import type { Resolvers, ResolversTypes } from './__generated__/resolvers.js';

export type AppSubjectMap = SubjectMap<Resolvers, ResolversTypes>;
export type AppAbility = GraphQLAbility<AppSubjectMap>;

export const typed = createTyped<AppSubjectMap>();
export const Subject = subjectsOf<AppSubjectMap>();

export function defineAbilitiesFor(userId: string | undefined): AppAbility {
  const { can, cannot, build } = createGraphQLAbility<AppSubjectMap>();
  if (!userId) {
    return build(); // no rules: everything denied
  }
  can(Actions.read, Subject.Note);
  can(Actions.update, Subject.Note, { userId }); // typed against Note's fields
  cannot(Actions.update, Subject.Note, { locked: true }).because('That note is locked');
  return build();
}
```

The actions are the five in `Actions`: `create`, `read`, `update`, `delete`, `manage` (any of them). `all` is CASL's any-subject name. A `because(...)` reason becomes the denial message in place of `Forbidden`.

`SubjectMap` covers every object, interface and union type in `Resolvers`, and leaves out the root operation types and custom scalars.

## Subjects are `__typename`s

CASL has to know what an object is before it can pick rules for it. Here that is always the object's `__typename`, so the subject names are the schema's type names.

- `typed('Note', { userId })` tags a plain object. A misspelled name or field is a compile error. Do not use CASL's `subject()` helper.
- `createCan` does the tagging for you when `typed` is its third argument.
- Checking an object without a string `__typename` throws.
- `Subject.Note` is the string `'Note'`. Every API takes the bare literal and checks it as strictly, so `subjectsOf` is only for autocomplete and renames.

```ts
import { defineAbilitiesFor, typed } from './abilities.js';

const ability = defineAbilitiesFor('alice');

ability.can('update', typed('Note', { userId: 'alice' })); // true: conditions evaluated
ability.can('update', typed('Note', { userId: 'bob' })); // false
ability.can('update', 'Note'); // true: "possible at all", conditions ignored
```

## Conditions

A `GraphQLAbility` is a CASL `MongoAbility`. A condition maps a field to a value (equality) or to mongo operators (`$eq`, `$ne`, `$in`, `$nin`, `$gt`, `$gte`, `$lt`, `$lte` and the rest of CASL's set).

```ts
import { createGraphQLAbility } from '@vantreeseba/graphql-casl';
import type { AppSubjectMap } from './abilities.js';

const { can, build } = createGraphQLAbility<AppSubjectMap>();

can('read', 'Note', { userId: 'alice' });
can('read', 'Note', { status: { $in: ['draft', 'live'] } });
can('read', 'Note', { version: { $gt: 2 }, title: { $ne: '' } });
can('read', 'User', ['id', 'name']); // only these fields, for `canUser.fields`

export const ability = build();
```

A field that is absent from the checked object makes its condition fail. When a parent resolver selects columns from the query (a Prisma `select` built from `info`), make it also select every field your rules condition on.

## Store rules

Rules are plain JSON. Persist `ability.rules` and rebuild with `buildGraphQLAbility`. Check stored rules with `validateGraphQLRules` where they are loaded: a stale one raises no error by itself, it just never grants.

```ts
import { buildGraphQLAbility, type GraphQLRule, validateGraphQLRules } from '@vantreeseba/graphql-casl';
import type { GraphQLSchema } from 'graphql';
import type { AppSubjectMap } from './abilities.js';

export function abilityFromRules(schema: GraphQLSchema, rules: GraphQLRule<AppSubjectMap>[]) {
  validateGraphQLRules(schema, rules); // PermissionsError naming every stale rule
  return buildGraphQLAbility<AppSubjectMap>(rules);
}
```

Pass `{ conditionFields: 'none' }` when rules condition on model columns the schema does not expose, and `{ operators: 'leaf' }` when the rules also go through a leaf filter adapter, which cannot translate `$not`, `$mod` or `$options`.
