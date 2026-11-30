# Quick start

The whole shape in one file: an ability per request, `createCan` bound to the context, a permissions map, and `applyPermissions` over an executable schema.

- [With generated types](#with-generated-types)

It also needs `npm install @graphql-tools/schema`. Save it as `quick-start.ts` in a package with `"type": "module"` and run it with `node quick-start.ts` (or `npx tsx quick-start.ts`).

```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import {
  Actions,
  accept,
  applyPermissions,
  createCan,
  createGraphQLAbility,
  createTyped,
  deny,
  type PermissionsMap,
} from '@vantreeseba/graphql-casl';
import { graphql } from 'graphql';

type Todo = { id: string; ownerId: string; title: string };
type Context = { userId?: string };

const todos: Todo[] = [
  { id: 't1', ownerId: 'alice', title: 'buy milk' },
  { id: 't2', ownerId: 'bob', title: 'walk dog' },
];

const baseSchema = makeExecutableSchema({
  typeDefs: /* GraphQL */ `
    type Query {
      todo(id: ID!): Todo
      health: String
    }
    type Todo {
      id: ID!
      title: String
    }
  `,
  resolvers: {
    Query: {
      todo: (_parent: unknown, args: { id: string }) => todos.find((todo) => todo.id === args.id),
      health: () => 'ok',
    },
  },
});

// Derive this from generated types in a real app: SubjectMap<Resolvers, ResolversTypes>.
type AppSubjectMap = { Todo: Todo };
const typed = createTyped<AppSubjectMap>();

// 1. What each caller may do.
function abilitiesFor(userId: string | undefined) {
  const { can, build } = createGraphQLAbility<AppSubjectMap>();
  if (userId) {
    can(Actions.read, 'Todo', { ownerId: userId }); // only your own
  }
  return build(); // no rules: everything is denied
}

// 2. Bind abilities and the auth check to the context.
const canUser = createCan<Context, AppSubjectMap>(
  async (ctx) => abilitiesFor(ctx.userId),
  (ctx) => ctx.userId != null,
  typed,
);

// 3. Say which rule guards which field.
const permissions: PermissionsMap = {
  Query: {
    todo: canUser.onResult(Actions.read, 'Todo'), // checks the record that was loaded
    health: accept, // public
  },
  Todo: accept, // reached only through a guarded field
};

// 4. Guard the schema. Fields the map does not name are denied.
const schema = applyPermissions(baseSchema, permissions, { fallbackRule: deny });

const run = (source: string, contextValue: Context) => graphql({ schema, source, contextValue });

console.log(await run('{ health todo(id: "t1") { title } }', { userId: 'alice' })); // both
console.log(await run('{ health todo(id: "t2") { title } }', { userId: 'alice' })); // todo: Forbidden
console.log(await run('{ health todo(id: "t1") { title } }', {})); // todo: Not authenticated
```

## With generated types

Replace the hand-written subject map, and pass `Resolvers` to the map and to `applyPermissions` so type and field names are checked at compile time:

```ts
import { applyPermissions, deny, type PermissionsMap, type SubjectMap } from '@vantreeseba/graphql-casl';
import type { Resolvers, ResolversTypes } from './__generated__/resolvers.js';
import { canUser } from './can.js';
import { baseSchema } from './schema.js';

export type AppSubjectMap = SubjectMap<Resolvers, ResolversTypes>;

const permissions: PermissionsMap<Resolvers> = {
  Query: { note: canUser.onResult('read', 'Note') },
  Note: canUser('read', 'Note'),
};

export const schema = applyPermissions<Resolvers>(baseSchema, permissions, { fallbackRule: deny });
```

The steps in detail: [abilities](abilities.md), [the permissions map](permissions-map.md), [applying it](apply-permissions.md).
