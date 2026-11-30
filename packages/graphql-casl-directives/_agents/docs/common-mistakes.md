# Common mistakes

Mistakes in SDL permissions that leave a field open or check less than they seem to, and the fix for each.

## Building the schema from `GraphQLObjectType` constructors

Directives are read from `astNode` and `extensionASTNodes`, which only SDL builders (`makeExecutableSchema`, `buildSchema`, `buildASTSchema`) set. A schema assembled from constructors has none, so the map is empty, nothing is guarded and nothing is reported. Pass `fallbackRule: deny` to `applyPermissions`, so an empty map denies, or write the map by hand.

## Expecting `@can` to check the row

`@can(action: "update")` asks whether the caller may update any `Note`. Conditions in the ability (`can('update', 'Note', { userId })`) are not evaluated; the runtime logs a warning. Use `canUser.onResult` (queries) or a `getSubjectData` extractor in a [hand-written entry](composing-with-a-map.md), and set `onUnconditionedSubject: 'throw'` on `createCan` to refuse the check instead.

## Forgetting the fields with no directive

They get no entry and are open by default. Pass `fallbackRule: deny`.

## Replacing a type's entry when composing

`{ ...fromDirectives, Query: { note: rule } }` drops every other directive on `Query`, and on a type with a type-level directive its `'*'` too. Spread `...fromDirectives.Query` inside.

## Calling `permissionsFromDirectives` and stopping there

It returns a map and enforces nothing. Pass the map to `applyPermissions` or `useGraphQLCasl`, and use the schema that `applyPermissions` returns.

## Flattening `names`

`@rule(names: ["isOwner", "isAdmin"])` passes SDL validation, because GraphQL coerces each string to a list, but the translator reads the arguments as written and reports a malformed `names`. Write both levels: `[["isOwner"], ["isAdmin"]]`.
