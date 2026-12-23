# Entry points

When to import `/scoping`, `/envelop` or `/apollo` beside the main entry, with the minimal wiring for each.

| Import | Gives | Use it when |
| --- | --- | --- |
| `@vantreeseba/graphql-casl` | `applyPermissions` and everything else | you own the schema and can replace it |
| `@vantreeseba/graphql-casl/scoping` | `scopeArgs` | the resolver is generated, and only its arguments are reachable |
| `@vantreeseba/graphql-casl/envelop` | `useGraphQLCasl` | Yoga, another envelop host, or a schema built or swapped for you |
| `@vantreeseba/graphql-casl/apollo` | `reportDenialsPlugin` | Apollo Server, guarded with `applyPermissions` under `onDeny: 'filter'` |

## Scoping

`scopeArgs` is a rule that folds the caller's ability into a filter and ANDs it onto the field's filter argument (`into`, `'where'` by default) before the resolver runs.

```ts
import { deny, type FilterAdapter, type PermissionsMap, rule, wrap } from '@vantreeseba/graphql-casl';
import { scopeArgs } from '@vantreeseba/graphql-casl/scoping';
import type { Resolvers } from './__generated__/resolvers.js';
import { canUser, type Context } from './can.js';

// A Prisma-shaped dialect. It must produce what the argument's input type really accepts.
const prismaFilter: FilterAdapter<object> = {
  rule: (conditions, inverted) => (inverted ? { NOT: conditions } : conditions),
  and: (filters) => ({ AND: filters }),
  or: (filters) => ({ OR: filters }),
  everything: () => ({}),
};

const isNotBanned = rule((_parent, _args, ctx: Context) => !ctx.banned);

export const permissions: PermissionsMap<Resolvers> = {
  Query: { notes: wrap(isNotBanned, scopeArgs(canUser, 'read', 'Note', { adapter: prismaFilter })) },
  '*': deny,
};
```

A caller the ability restricts not at all keeps their arguments untouched. One with no matching rule gets `Forbidden`, or an empty result under `onDenyAll: 'nothing'`, which needs an adapter with `nothing()`. Keep the default on mutations. An adapter with `leaf` and `not` instead of `rule` receives each comparison as `{ path, operator, value }`, for a dialect that spells operators differently; it must throw on one it cannot express. `accessibleBy(ability, action, subject, adapter?)` takes the same adapters for a resolver you write.

## Envelop and Yoga

```ts
import { deny } from '@vantreeseba/graphql-casl';
import { useGraphQLCasl } from '@vantreeseba/graphql-casl/envelop';
import { createYoga } from 'graphql-yoga';
import type { Resolvers } from './__generated__/resolvers.js';
import { permissions } from './permissions.js';
import { baseSchema } from './schema.js';

export const yoga = createYoga({
  schema: baseSchema,
  plugins: [useGraphQLCasl<Resolvers>({ permissions, fallbackRule: deny, onDeny: 'filter' })],
});
```

It takes every `applyPermissions` option except `inPlace`, with the same meaning. It validates the map when the schema arrives, guards fields that have no resolver of their own, and reports filtered denials itself, on each event of a subscription too. It guards a subscription field's `resolve` and never its `subscribe`, so a denied caller still opens the stream and is refused on each event: check inside `subscribe` as well. Use it or `applyPermissions`, never both.

## Apollo Server

```ts
import { ApolloServer } from '@apollo/server';
import { applyPermissions } from '@vantreeseba/graphql-casl';
import { reportDenialsPlugin } from '@vantreeseba/graphql-casl/apollo';
import type { Resolvers } from './__generated__/resolvers.js';
import type { Context } from './can.js';
import { permissions } from './permissions.js';
import { baseSchema } from './schema.js';

export const server = new ApolloServer<Context>({
  schema: applyPermissions<Resolvers>(baseSchema, permissions, { onDeny: 'filter' }),
  plugins: [reportDenialsPlugin()],
});
```

The plugin only reports: enforcement is all in `applyPermissions`. It works on Apollo Server 4 and 5 and does nothing under `'reject'` or `'mask'`. A `@defer` or `@stream` response is left alone, so a denial held for a deferred payload goes unreported.

## Anything else

`resolvePermissions(schema, permissions, options)` is the same layer with nothing attached: it returns a `(typeName, fieldName) => Rule | undefined` lookup.

```ts
import { resolvePermissions } from '@vantreeseba/graphql-casl';
import type { GraphQLFieldResolver } from 'graphql';
import type { Resolvers } from './__generated__/resolvers.js';
import { permissions } from './permissions.js';
import { baseSchema } from './schema.js';

const ruleFor = resolvePermissions<Resolvers>(baseSchema, permissions);

export function guard(resolver: GraphQLFieldResolver<unknown, unknown>): GraphQLFieldResolver<unknown, unknown> {
  return (root, args, context, info) => {
    const rule = ruleFor(info.parentType.name, info.fieldName);
    const next = async () => resolver(root, args, context, info);
    return rule ? rule(next, root, args, context, info) : next();
  };
}
```
