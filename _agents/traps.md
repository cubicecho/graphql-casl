# Traps

Things in graphql-casl that have already caught someone. This file lives at `_agents/traps.md`. Read the entries
for the area you are about to change. When the code is fixed so a trap can no longer happen, remove its entry.

## Arguments a rule rewrites skip GraphQL input coercion

- **Symptom:** a misspelled or wrong-dialect filter injected by a rule reaches the resolver verbatim, with no
  GraphQL error; the data layer then throws something unrelated, or ignores the clause and returns unscoped
  rows.
- **Cause:** rules run after GraphQL has coerced the client's arguments, so arguments passed on to `resolve`
  are never checked against the field's input type.
- **Avoid it by:** testing any rule that rewrites arguments (`scopeArgs`, `validateArgs`, a filter adapter)
  against the real generated resolver, not a stub; make an adapter throw on anything its dialect can't express
  rather than drop it.
- **Where:** `packages/graphql-casl/src/scoping.ts::scopeArgs`, `packages/graphql-casl/src/conditions.ts::LeafAdapter`,
  `packages/graphql-casl/test/recipes/drizzleGraphql.ts`

## Argument scoping does not reach generated relation fields

- **Symptom:** a root field scoped with `scopeArgs` returns only the caller's rows, but a client walking a
  relation below it (`activityType { habits }`) gets another tenant's rows.
- **Cause:** drizzle-graphql's relation loader never reads the relation field's arguments, so a `where`
  injected there is silently ignored. Nothing in this library sees that traversal.
- **Avoid it by:** treating `/scoping` as a root-field mechanism: give each relation field its own rule (deny
  it, or authorize the parent), or scope in the data layer.
- **Where:** `packages/graphql-casl/src/scoping.ts::scopeArgs` · Tracked as: cubicecho/drizzle-graphql#37
