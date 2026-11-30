<!-- AI agents: read llms.txt and _agents/docs/ for the full, version-matched API. -->

# @vantreeseba/graphql-casl-directives

`@can` and `@rule` directives for
[`@vantreeseba/graphql-casl`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/README.md): declare permissions in SDL, next to the
fields they guard, instead of in a parallel map.

It is a translator, not an enforcer. `permissionsFromDirectives` reads the directives off a schema and
returns the `PermissionsMap` you would otherwise write by hand, and the runtime enforces that exactly as
before.

## Install

```bash
npm install @vantreeseba/graphql-casl-directives @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware
```

## Quick start

It needs `npm install @graphql-tools/schema`. Save it as `quick-start.ts` in a package with
`"type": "module"` and run `node quick-start.ts`.

```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import { accept, applyPermissions, createCan, createGraphQLAbility, createTyped, deny, rule } from '@vantreeseba/graphql-casl';
import { directiveTypeDefs, permissionsFromDirectives } from '@vantreeseba/graphql-casl-directives';
import { graphql } from 'graphql';

type Note = { id: string; userId: string; body: string; secret: string };
type Context = { userId?: string; roles?: string[] };
type AppSubjectMap = { Note: Note };

const typeDefs = /* GraphQL */ `
  type Query {
    notes: [Note!] @can(action: "read")
    version: String @rule(names: [["isPublic"]])
  }

  type Note @can(action: "read") {
    id: ID!
    body: String
    secret: String @rule(names: [["isOwner"], ["isAdmin"]])
  }
`;

const resolvers = {
  Query: {
    notes: (): Note[] => [{ id: 'n1', userId: 'alice', body: 'hi', secret: 'shh' }],
    version: () => '1',
  },
};

const baseSchema = makeExecutableSchema({ typeDefs: [directiveTypeDefs, typeDefs], resolvers });

const canUser = createCan<Context, AppSubjectMap>(
  async (ctx) => {
    const { can, build } = createGraphQLAbility<AppSubjectMap>();
    if (ctx.userId) {
      can('read', 'Note');
    }
    return build();
  },
  (ctx) => ctx.userId != null,
  createTyped<AppSubjectMap>(),
);

// The rules @rule(names:) may name, keyed by the name used in the SDL.
const rules = {
  isPublic: accept,
  isAdmin: rule((_parent, _args, ctx: Context) => ctx.roles?.includes('admin') || 'Admins only'),
  isOwner: rule((parent, _args, ctx: Context) => (parent as Note).userId === ctx.userId || 'Not yours'),
};

const permissions = permissionsFromDirectives(baseSchema, { can: canUser, rules });

const schema = applyPermissions(baseSchema, permissions, { fallbackRule: deny });

const run = (contextValue: Context) => graphql({ schema, source: '{ version notes { body secret } }', contextValue });

console.log(await run({ userId: 'alice' })); // everything
console.log(await run({ userId: 'bob' })); // secret: Admins only
console.log(await run({})); // only version
```

## Documentation

- [Install and guard a schema](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/_agents/docs/01-install.md)
- [The two directives](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/_agents/docs/directives.md): what lands where, problems, limits
- [Compose with a hand-written map](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/_agents/docs/composing-with-a-map.md)
- [Common mistakes](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/_agents/docs/common-mistakes.md)
- [Every export](https://cdn.jsdelivr.net/npm/@vantreeseba/graphql-casl-directives/llms.txt), as `llms.txt`
- [Changelog](https://github.com/cubicecho/graphql-casl/blob/main/CHANGELOG.md)

## License

[MIT](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/LICENSE) © Benjamin Van Treese
