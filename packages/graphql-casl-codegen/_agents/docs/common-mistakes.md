# Common mistakes

Configurations that generate a file which does not compile or cannot be imported, and the fix for each.

## Emitting into a different file from `typescript-resolvers`

The output names `Resolvers` and `ResolversTypes` without importing them, so on its own it fails to compile with `Cannot find name 'Resolvers'`. Keep all three plugins in one output, as [Install](01-install.md) shows.

## Renaming `Resolvers` without telling the plugin

If `typescript-resolvers` emits another name, set `resolversTypeName` and `resolversTypesName` to match. For `typesPrefix: 'Gql'` the types are `GqlResolvers` and `GqlResolversTypes`:

```ts
// codegen.ts
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: './schema.graphql',
  generates: {
    'src/permissions.generated.ts': {
      plugins: ['typescript', 'typescript-resolvers', '@vantreeseba/graphql-casl-codegen'],
      config: {
        typesPrefix: 'Gql',
        resolversTypeName: 'GqlResolvers',
        resolversTypesName: 'GqlResolversTypes',
      },
    },
  },
};

export default config;
```

## Skipping the runtime

`@vantreeseba/graphql-casl` is an optional peer, so npm does not install it, but the generated file imports from it at run time. Install it as a regular dependency, not a dev one.

## Reading names out of `Subject`

`Subject` is a `Proxy`, not a const object: `Object.keys(Subject)` is `[]` and spreading it gives `{}`. Use property access.
