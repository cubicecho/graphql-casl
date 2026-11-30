# Generated output

What the plugin appends to the generated file, which schema types become subjects, and how to use the bindings with the runtime.

```ts
import { createGraphQLAbility, createTyped, type SubjectMap, subjectsOf } from '@vantreeseba/graphql-casl';

export type AppSubjectMap = SubjectMap<Resolvers, ResolversTypes>;

export const Subject = subjectsOf<AppSubjectMap>();

export const typed = createTyped<AppSubjectMap>();

export const ability = () => createGraphQLAbility<AppSubjectMap>();
```

- `AppSubjectMap`: every subject and its fields, derived from the types in the same file.
- `Subject`: subject names, so `Subject.Todo` is the literal `'Todo'`.
- `typed`: tags a plain object with its `__typename`; pass it to `createCan`.
- `ability`: starts a typed CASL ability builder.

The output depends only on the config, never on the schema: no type name is written into it. Object, interface and union types become subjects. Root operation types, introspection types, scalars, enums and inputs do not. A new type is available as `Subject.NewType` once `typescript-resolvers` emits it.

## Use it

`createCan` stays in your code, because it needs your context and auth check.

```ts
import { Actions, createCan } from '@vantreeseba/graphql-casl';
import { type AppSubjectMap, ability, Subject, typed } from './permissions.generated.js';

type Context = { userId?: string };

function defineAbilitiesFor(userId: string | undefined) {
  const { can, build } = ability();
  if (userId) {
    can(Actions.read, Subject.Note);
    can(Actions.update, Subject.Note, { userId });
  }
  return build();
}

export const canUser = createCan<Context, AppSubjectMap>(
  async (ctx) => defineAbilitiesFor(ctx.userId),
  (ctx) => ctx.userId != null,
  typed,
);
```

## A file generated with `createSubjects`

Older output listed every type name in a `createSubjects` call, which is deprecated but still exported. Rerun codegen to get the shorter form. Nothing else changes: `Subject.Todo` means the same.
