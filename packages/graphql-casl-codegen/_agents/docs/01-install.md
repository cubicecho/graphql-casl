# Install and configure

Add the plugin after `typescript` and `typescript-resolvers` in one output file, and rename what it emits or references with its config.

```sh
npm install -D @vantreeseba/graphql-casl-codegen @graphql-codegen/cli @graphql-codegen/typescript @graphql-codegen/typescript-resolvers
# the runtime the generated code imports from, and its peers
npm install @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware
```

```ts
// codegen.ts
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: './schema.graphql',
  generates: {
    'src/permissions.generated.ts': {
      plugins: ['typescript', 'typescript-resolvers', '@vantreeseba/graphql-casl-codegen'],
    },
  },
};

export default config;
```

Run `npx graphql-codegen`. What lands in the file is on [Generated output](generated-output.md).

## Options

All are optional strings. A value that is not a string fails codegen.

| Option | Default | Sets |
| --- | --- | --- |
| `importPath` | `@vantreeseba/graphql-casl` | the module the generated code imports from |
| `subjectMapTypeName` | `AppSubjectMap` | the name of the subject-map type |
| `subjectConstName` | `Subject` | the name of the subject-name namespace |
| `typedName` | `typed` | the name of the tagger |
| `abilityName` | `ability` | the name of the ability factory |
| `resolversTypeName` | `Resolvers` | the `Resolvers` type to reference |
| `resolversTypesName` | `ResolversTypes` | the `ResolversTypes` type to reference |

The plugin reads only these keys, so options for the other plugins can sit in the same block:

```ts
// codegen.ts
import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  schema: './schema.graphql',
  generates: {
    'src/permissions.generated.ts': {
      plugins: ['typescript', 'typescript-resolvers', '@vantreeseba/graphql-casl-codegen'],
      config: { useTypeImports: true, subjectConstName: 'Subjects', abilityName: 'buildAbility' },
    },
  },
};

export default config;
```
