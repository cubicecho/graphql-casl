# Install and guard a schema

Add `directiveTypeDefs` to your SDL, translate the directives into a map with `permissionsFromDirectives`, and enforce the map with the runtime.

```sh
npm install @vantreeseba/graphql-casl-directives @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware
npm install @graphql-tools/schema
```

This package is a translator, not an enforcer. It decides which rule guards which field; `applyPermissions` or `useGraphQLCasl` from `@vantreeseba/graphql-casl` enforces the map, with its wildcards, `fallbackRule` and error control unchanged.

```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import { accept, applyPermissions, createCan, createGraphQLAbility, createTyped, deny, rule } from '@vantreeseba/graphql-casl';
import { directiveTypeDefs, permissionsFromDirectives } from '@vantreeseba/graphql-casl-directives';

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

export const schema = applyPermissions(baseSchema, permissions, { fallbackRule: deny });
```

With envelop, pass the same map to the plugin instead, and leave out `applyPermissions`:

```ts
import { useGraphQLCasl } from '@vantreeseba/graphql-casl/envelop';
import { permissions } from './directive-permissions.js';

export const plugins = [useGraphQLCasl({ permissions })];
```

`can` is needed only if the SDL uses `@can`, and `rules` only if it uses `@rule`. The directives are on [their own page](directives.md).
