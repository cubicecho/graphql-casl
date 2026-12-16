# Field-level rules

> Part of the [`@vantreeseba/graphql-casl` guides](../../README.md#guides).

A `PermissionsMap` key can be any type, not just `Query`/`Mutation`, so rules
attach to individual fields. A field rule's condition usually belongs to the
*parent* — "read `User.email` only when it's your own user" says nothing about
the field's args — so `getSubjectData` receives `parent` as its second argument:

```ts
import type { ParentOf } from '@vantreeseba/graphql-casl';
import type { UserResolvers } from './__generated__/resolvers.js';

export const permissions: PermissionsMap<Resolvers> = {
  User: {
    email: canUser(
      Actions.read,
      Subject.User,
      (_args, parent: ParentOf<UserResolvers['email']>) => ({ id: parent.id }),
    ),
  },
};
```

`parent` is additive — existing single-argument extractors are unaffected.

> ⚠️ **If your resolvers project by selection set, select what your rules read.**
> Under plain `graphql-js` execution a parent resolver returns its whole object,
> so a field rule reliably sees the fields it conditions on. That stops being
> true when the parent resolver narrows by `info` — a Prisma `select` built from
> the selection set, or schema delegation — because a field the client didn't
> request may be absent, and an absent field makes a CASL condition *fail*
> rather than error. Nothing can fix that from inside a rule: the parent has
> already resolved by the time a field rule runs. `graphql-middleware`'s
> `fragment` option does not help either — it fills a `fragmentReplacements`
> array that no current graphql-tools release reads, under plain execution or
> stitching alike. Have the parent resolver select the fields your rules
> condition on — or, on a stitched schema, see below.

## Stitched schemas

On a schema built with `@graphql-tools/stitch` there is no parent resolver to
edit: what a subschema is asked for is built from the client's query. Stitching's
own `selectionSet` hints add fields to that request, and where the rules sit
decides whether they see them.

**Guard the subschema, hint at the gateway.** Apply permissions to the subschema
before stitching, and give the gateway a `selectionSet` hint for each field whose
rule reads the parent. The subschema is then asked for the hinted fields, so its
field rules see them, and each rule runs once:

```ts
const gateway = stitchSchemas({
  subschemas: [{ schema: applyPermissions(itemsSchema, permissions) }],
  resolvers: {
    Item: { name: { selectionSet: '{ ownerId }', resolve: (item) => item.name } },
  },
});
```

**Don't rely on a parent-reading rule on the gateway.** `@graphql-tools/stitch`
9 through 11 hand a gateway field the hinted fields on its parent; 12 does not. There a
hinted gateway resolver runs twice — the second time with its parent narrowed to
the client's selection — and a merged type's `fields: { … selectionSet }` hint
never reaches the gateway parent, so a parent-conditioned rule on the gateway
denies even with the hint. A rule that conditions on fields from *another*
subschema has no reliable place on stitch 12 yet; keep parent-reading rules
next to the data they read.
