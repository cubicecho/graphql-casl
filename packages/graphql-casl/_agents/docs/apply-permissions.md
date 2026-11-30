# Apply the map to a schema

What `applyPermissions` validates and guards, the options that change it, and what a client sees when a field is denied.

- [Guard a schema](#guard-a-schema)
- [Choose what is covered](#choose-what-is-covered)
- [What a client sees](#what-a-client-sees)
- [Filter instead of reject](#filter-instead-of-reject)
- [Errors that are not denials](#errors-that-are-not-denials)
- [Apply in place](#apply-in-place)
- [Test without the rules](#test-without-the-rules)

## Guard a schema

```ts
import { applyPermissions, deny } from '@vantreeseba/graphql-casl';
import { GraphQLError } from 'graphql';
import type { Resolvers } from './__generated__/resolvers.js';
import { permissions } from './permissions.js';
import { baseSchema } from './schema.js';

export const schema = applyPermissions<Resolvers>(baseSchema, permissions, {
  fallbackRule: deny,
  strict: true,
  fallbackError: new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } }),
});
```

The map is checked against the schema first. Unknown types and fields, values that are not rules, and entries that could never run (a named field on a union, an introspection type) raise one `PermissionsError` whose `problems` lists them all. `validatePermissions(schema, permissions)` is that check alone, and is much cheaper on a big schema.

The result is a guarded copy of the schema. To enforce the same map elsewhere, see [Entry points](entry-points.md).

## Choose what is covered

| Mode | Spelling | Guarantee |
| --- | --- | --- |
| Granular | the default | only what the map names is guarded; everything else is open |
| Protect all | `fallbackRule: deny` | every field is guarded, so a field added later ships closed |
| Strict | `strict: true`, with either | changes two defaults: `onDeny: 'filter'` and `allowExternalErrors: false` |

`fallbackRule` covers the fields of object types as well as the root fields, so under `deny` the map needs an entry for `Note` too, not just for `Query.note`. Introspection is never guarded.

CASL's own deny-by-default is about abilities: an action no rule grants is denied. It says nothing about a field that has no entry in the map.

## What a client sees

A denial is an ordinary GraphQL error:

```json
{
  "data": { "updateNote": null },
  "errors": [{ "message": "Forbidden", "path": ["updateNote"] }]
}
```

A denied non-null field has no `null` to land on, so it nulls its nearest nullable ancestor. Denying `notes: [Note!]!` on `Query` makes the whole `data` `null`, along with everything else the query asked for. `onDeny: 'filter'` avoids that.

`fallbackError` takes an `Error`, a message, or a function of `(error, parent, args, context, info)`. It rewords only denials that did not name their own error: a check's string or `Error`, and a CASL `because(...)` reason, are kept.

## Filter instead of reject

| `onDeny` | Denied field | The client is told |
| --- | --- | --- |
| `'reject'` (default) | throws | an `errors` entry |
| `'filter'` | `null`, or `[]` for a non-null list | an `errors` entry with the path and `extensions.code` `UNAUTHORIZED_FIELD_OR_TYPE` |
| `'mask'` | `null`, or `[]` for a non-null list | nothing |

A non-null field that is not a list still throws in every mode.

Under `'filter'`, a non-null list resolved to `[]` cannot carry its own error, so the denial is held on the context object until `reportDenials` merges it into the result. `report: 'extensions'` sends every denial that way, into `extensions.authorizationErrors`. The [`/envelop` and `/apollo` plugins](entry-points.md) call it for you; anywhere else, call it yourself:

```ts
import { reportDenials } from '@vantreeseba/graphql-casl';
import { type DocumentNode, execute } from 'graphql';
import type { Context } from './can.js';
import { schema } from './guarded-schema.js';

export async function run(document: DocumentNode, contextValue: Context) {
  return reportDenials(contextValue, await execute({ schema, document, contextValue }));
}
```

## Errors that are not denials

An error thrown by a resolver, or by a rule that broke (a `getAbility` that threw, a bug in a check), is not a denial and is never filtered or masked.

| Failure | No `fallbackError` | With `fallbackError` |
| --- | --- | --- |
| denial that named no error | `Forbidden` | replaced |
| resolver error | reaches the client | reaches the client; replaced under `allowExternalErrors: false` |
| rule that broke | reaches the client | replaced; rethrown as itself under `debug: true` |

`allowExternalErrors` defaults to `true`, the opposite of `graphql-shield`.

## Apply in place

`inPlace: true` replaces the resolvers on the schema you pass instead of building a guarded copy. Per-request cost is the same; it only makes applying faster, which matters in test suites, hot reload and per-tenant schemas. The schema is mutated and returned, and guarding one that is already guarded in place throws.

## Test without the rules

`disabled: true` validates the map and returns the schema you passed, unguarded. It is for tests that seed fixtures through the same resolvers. Never wire it to an environment variable.
