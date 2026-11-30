# Install and generate the types

Install the package with its peers, and generate the `Resolvers` and `ResolversTypes` that every type helper is keyed off, or start without them.

```sh
npm install @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware

# only for an import of `@vantreeseba/graphql-casl/envelop`
npm install @envelop/core @envelop/on-resolve
```

The package is ESM only and has no runtime dependencies. The two envelop packages are optional peers, so npm does not install them by itself. `/scoping` and `/apollo` need nothing extra: `/apollo` is typed against the shape of Apollo Server's plugin contract, not against `@apollo/server`.

## Generate the types

Subject names, condition fields and the keys of a `PermissionsMap` all come from your generated `Resolvers` and `ResolversTypes`, so a typo in any of them is a compile error.

```ts
// codegen.ts
import type { CodegenConfig } from '@graphql-codegen/cli';

export default {
  schema: './schema.graphql',
  generates: {
    'src/__generated__/resolvers.ts': {
      plugins: [
        'typescript',
        'typescript-resolvers',
        '@vantreeseba/graphql-casl-codegen', // optional
      ],
    },
  },
} satisfies CodegenConfig;
```

`typescript` and `typescript-resolvers` are all this library needs. The optional `@vantreeseba/graphql-casl-codegen` plugin appends the `AppSubjectMap`, `Subject`, `typed` and `ability` bindings that [Abilities, subjects and conditions](abilities.md) otherwise writes by hand.

## Start without generated types

Codegen is an upgrade, not a precondition.

- **The map.** `PermissionsMap` with no type argument (or with `AnyResolvers`, its default) accepts any type and field name. `applyPermissions` still checks every name against the real schema and throws one `PermissionsError` listing all that do not exist, so a stale key fails when the server starts instead of when you build. On a large generated CRUD schema this is the intended starting point.
- **The subjects.** `AppSubjectMap` only needs an object type per subject, so a hand-written one works everywhere a derived one does:

```ts
import { createGraphQLAbility, createTyped } from '@vantreeseba/graphql-casl';

export type AppSubjectMap = {
  Note: { id: string; userId: string; status: string };
  User: { id: string };
};

export const typed = createTyped<AppSubjectMap>();
export const ability = () => createGraphQLAbility<AppSubjectMap>();
```
