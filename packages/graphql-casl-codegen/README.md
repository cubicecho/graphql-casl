<!-- AI agents: read llms.txt and _agents/docs/ for the full, version-matched API. -->

# @vantreeseba/graphql-casl-codegen

A [GraphQL Code Generator](https://the-guild.dev/graphql/codegen) plugin that emits the
[`@vantreeseba/graphql-casl`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/README.md) subject bindings for your generated
resolver types: the subject map, the subject names, the `typed` tagger and an ability builder. They derive
from the types in the same file, so there is no list of subjects to keep in step with the schema.

## Install

```bash
npm install -D @vantreeseba/graphql-casl-codegen @graphql-codegen/cli @graphql-codegen/typescript @graphql-codegen/typescript-resolvers
npm install @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware
```

## Quick start

List it after `typescript` and `typescript-resolvers`, in the same output file:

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

Run `npx graphql-codegen`, and the file ends with:

```ts
export type AppSubjectMap = SubjectMap<Resolvers, ResolversTypes>;

export const Subject = subjectsOf<AppSubjectMap>();

export const typed = createTyped<AppSubjectMap>();

export const ability = () => createGraphQLAbility<AppSubjectMap>();
```

## Documentation

- [Install and configure](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/_agents/docs/01-install.md), with every option
- [Generated output](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/_agents/docs/generated-output.md), and using it with `createCan`
- [Common mistakes](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/_agents/docs/common-mistakes.md)
- [Every export](https://cdn.jsdelivr.net/npm/@vantreeseba/graphql-casl-codegen/llms.txt), as `llms.txt`
- [Changelog](https://github.com/cubicecho/graphql-casl/blob/main/CHANGELOG.md)

## License

[MIT](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/LICENSE) © Benjamin Van Treese
