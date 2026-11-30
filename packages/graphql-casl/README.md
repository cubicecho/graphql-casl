<!-- AI agents: read llms.txt and _agents/docs/ for the full, version-matched API. -->

# @vantreeseba/graphql-casl

Permission rules for GraphQL resolvers, built on [CASL](https://casl.js.org/) and
[`graphql-middleware`](https://github.com/maticzav/graphql-middleware). Declare a rule per type or field
in one `PermissionsMap`; each runs before its resolver, or on what the resolver loaded, and an error
replaces what the caller may not see.

CASL has to know what an object is before it can pick a rule for it, which is the hard part of binding it
to a data source: plain rows carry no type name. GraphQL already gives every object one, in `__typename`.
So the subjects here are your schema's types. They come from your own generated resolver types, nothing is
listed by hand, and a misspelled type, field or condition is a compile error. You can also start with no
generated types at all and have the map checked when the server starts.

Rules guard resolvers, so they are defense in depth: ownership enforced in the data layer holds on paths a
resolver rule cannot see.

## Install

```bash
npm install @vantreeseba/graphql-casl @casl/ability graphql graphql-middleware
```

ESM only. `/envelop` also needs `@envelop/core` and `@envelop/on-resolve`.

## Quick start

A todo API where callers may read only their own todos. It needs `npm install @graphql-tools/schema`. Save
it as `quick-start.ts` in a package with `"type": "module"` and run `node quick-start.ts`.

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

## Documentation

- [Install and generate the types](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/01-install.md), or start without them
- [Quick start](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/02-quick-start.md)
- [Abilities, subjects and conditions](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/abilities.md)
- [The permissions map](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/permissions-map.md): kinds of rule, IDOR, precedence
- [Apply the map to a schema](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/apply-permissions.md): coverage, responses, errors
- [Entry points](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/entry-points.md): `/scoping`, `/envelop`, `/apollo`
- [Common mistakes](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/_agents/docs/common-mistakes.md)
- [Every export](https://cdn.jsdelivr.net/npm/@vantreeseba/graphql-casl/llms.txt), as `llms.txt`
- [API reference](https://github.com/cubicecho/graphql-casl/wiki)
- [Coming from `graphql-shield`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/shield-migration.md)
- [Changelog](https://github.com/cubicecho/graphql-casl/blob/main/CHANGELOG.md)
- Companion packages: [`@vantreeseba/graphql-casl-codegen`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/README.md)
  generates the subject bindings, and
  [`@vantreeseba/graphql-casl-directives`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/README.md) declares the map in SDL

### Guides

One page per topic, in rough order of how often it comes up.

| Guide | Use it when |
| --- | --- |
| [Post-execution rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/post-execution-rules.md) | The condition belongs to the record the resolver loads, not to the client's arguments |
| [Field-level rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/field-level-rules.md) | A single field of a type needs its own rule |
| [Field permissions from the ability](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/field-permissions-from-the-ability.md) | The ability already lists fields (`can('read', 'User', ['id'])`) and you don't want to restate them |
| [Combining rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/combining-rules.md) | A field needs more than one check — `and` / `or` / `not` / `chain` / `race` / `wrap` |
| [Caching a rule's answer](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/caching.md) | An async rule runs once per field per object and should run once per request, or once per row |
| [Granting a parent's decision to its fields](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/granted-scopes.md) | A list already authorized its rows and the type rule re-checks them once per field |
| [Error control](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/error-control.md) | `Forbidden` isn't enough: you need codes, filtering, or a look at what actually broke |
| [Wildcards](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/wildcards.md) | One rule should cover a whole type, or one field across every type |
| [Rules on interfaces](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/interface-rules.md) | One rule should cover every type implementing an interface, new ones included |
| [Row-level filtering](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/row-level-filtering.md) | A list should return fewer rows rather than be denied outright |
| [Scoping generated resolvers](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/scoping.md) | The resolver is generated and you can only reach its arguments |
| [Validating arguments](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/validating-arguments.md) | The arguments need checking the SDL cannot express — blank strings, ranges, one field against another |
| [Using the map without `graphql-middleware`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/custom-integration.md) | You're building your own integration |
| [Enforcing the map through envelop](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/envelop.md) | Yoga, Apollo 4+, a gateway, or any schema you don't own |
| [Delegating to an external policy engine](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/external-policy-engine.md) | Permissions are relationship-derived — OpenFGA, Cerbos, OPA, Oso |
| [Persisting rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/stored-rules.md) | Rules live in a database rather than in code |
| [Testing your permissions](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/testing.md) | You want the rules covered, including the argument-forging case |

## License

[MIT](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/LICENSE) © Benjamin Van Treese
