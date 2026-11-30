# Topic guides

One line per advanced topic with the exports it uses and its main constraint, and a link to the full guide on GitHub.

| Topic | Exports | Constraint | Guide |
| --- | --- | --- | --- |
| Check the loaded record | `canUser.onResult` | needs `typed`; refuses root mutations; `null` passes through | [Post-execution rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/post-execution-rules.md) |
| A rule on one field, from its parent | `canUser`, `ParentOf` | `getSubjectData(args, parent)`; the parent must select what the rule reads | [Field-level rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/field-level-rules.md) |
| Field lists from the ability | `canUser.fields` | denies every field of the type no ability rule mentions | [Field permissions from the ability](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/field-permissions-from-the-ability.md) |
| Several checks on one field | `and`, `or`, `not`, `chain`, `race`, `wrap` | a throwing operand loses in `or` and `race`, fails the rest | [Combining rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/combining-rules.md) |
| An expensive check | `rule(check, { cache })`, `CacheMode` | `'strict'` does not key on the field name | [Caching](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/caching.md) |
| Rows a list already authorized | `grants`, `granted`, `race` | per request, never transitive; use `race`, not `or` | [Granted scopes](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/granted-scopes.md) |
| Codes, filtering, masking | `fallbackError`, `onDeny`, `reportDenials` | see [Apply the map](apply-permissions.md) | [Error control](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/error-control.md) |
| One rule for many fields | `'*'` in either position | one entry wins; they never compose | [Wildcards](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/wildcards.md) |
| One rule for every implementor | an interface or union type key | two interfaces covering one field are rejected | [Rules on interfaces](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/interface-rules.md) |
| Fewer rows instead of a denial | `accessibleBy`, `FilterAdapter` | `null` means deny all | [Row-level filtering](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/row-level-filtering.md) |
| Generated resolvers | `scopeArgs` | scopes one field, not relations below it | [Scoping](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/scoping.md) |
| Argument validation | `validateArgs`, `ValidatedArgs` | the resolver gets the parsed output; compose with `wrap` | [Validating arguments](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/validating-arguments.md) |
| Your own integration | `resolvePermissions` | see [Entry points](entry-points.md#anything-else) | [Custom integration](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/custom-integration.md) |
| Envelop hosts | `useGraphQLCasl` | instead of `applyPermissions` | [Envelop](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/envelop.md) |
| OpenFGA, Cerbos, OPA, Oso | `rule` with `cache` | an async check per field; cache it | [External policy engine](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/external-policy-engine.md) |
| Rules in a database | `buildGraphQLAbility`, `validateGraphQLRules` | a stale rule never grants and never errors | [Persisting rules](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/stored-rules.md) |
| Tests | `validatePermissions`, `disabled` | also assert that the resolver never ran | [Testing](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/testing.md) |
| Porting a shield map | all of the above | `allowExternalErrors` has the opposite default | [Coming from graphql-shield](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/docs/guides/shield-migration.md) |
