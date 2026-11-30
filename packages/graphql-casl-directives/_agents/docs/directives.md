# The two directives

What `@can` and `@rule` translate to, where each lands in the permissions map, and which problems are reported.

```graphql
directive @can(action: String!, subject: String) repeatable on FIELD_DEFINITION | OBJECT | INTERFACE
directive @rule(names: [[String!]!]!) repeatable on FIELD_DEFINITION | OBJECT | INTERFACE
```

`directiveTypeDefs` holds these definitions; put it in `typeDefs` before your own SDL.

## `@can(action:, subject:)`

Becomes `can(action, subject)` on the `createCan` builder you pass: a bare CASL possibility check, like `canUser('read', 'Note')` in a map. `action` is `create`, `read`, `update`, `delete` or `manage`.

`subject` defaults to the type the directive is written on. On a root field it defaults to the field's return type, so `notes: [Note!]! @can(action: "read")` checks `Note`. A root field that returns a scalar or an enum has nothing to infer, nor has a root type (`type Query @can(...)`), so name the subject there.

## `@rule(names:)`

Becomes rules from the registry you pass. Inner lists combine with `and`, the outer list with `or`:

```graphql
type Note {
  # (isOwner AND isVerified) OR isAdmin
  secret: String @rule(names: [["isOwner", "isVerified"], ["isAdmin"]])
}
```

A registry entry is any checkable rule: one from `rule()`, `createCan()`, the combinators, or `accept` / `deny`.

## Where each lands

- **On a field:** that field's entry.
- **On an object type:** the type's `'*'` entry. A field of that type with its own directive gets `and(typeRule, fieldRule)`, because the runtime never composes a wildcard with a field entry.
- **On an interface, or a field of one:** every implementing type, as if written there. A `@can` there with no `subject` checks the interface's name.
- **Several on one site** (two on a field, one on the type and one on the field, one on an interface and one on the implementor): `and`, in SDL order. `extend type` directives count.
- **No directive:** no entry, so `fallbackRule` applies.

| SDL | Map entry |
| --- | --- |
| `Query { notes: [Note!] @can(action: "read") }` | `Query: { notes: canUser('read', 'Note') }` |
| `Mutation { purge: Boolean @rule(names: [["isAdmin"]]) }` | `Mutation: { purge: isAdmin }` |
| `type Note @can(action: "read") { … }` | `Note: { '*': canUser('read', 'Note') }` |
| and on its field, `secret: String @rule(names: [["isOwner"], ["isAdmin"]])` | `Note: { secret: and(canUser('read', 'Note'), or(isOwner, isAdmin)) }` |

## Problems are reported together

A schema that does not translate throws one `PermissionsError` whose `problems` lists every mistake: an unknown `action`, a subject that cannot be inferred or is not a non-empty string, a name missing from the registry, a registry entry that is not checkable, a `names` that is not a non-empty list of non-empty lists, `@can` with no `can` builder, and `@rule` with no `rules`.

```text
graphql-casl: the schema directives could not be translated.
  - `@can` on `Query.version` has no `subject` and none can be inferred: the field returns the scalar `String`. Name it, e.g. `@can(action: "read", subject: "...")`.
  - `@rule` on `Mutation.purge` names `isAdmn`, which is not in the rules registry.
```

## Limits

- **No union site.** The SDL validator rejects a directive on a union. Guard the fields that return it, or each member type.
- **Only the five actions.** `Action` is a closed union in the runtime.
- **Only checkable rules.** `onResult`, `scopeArgs` and `wrap` cannot be named from SDL; [compose a map](composing-with-a-map.md) for them.
- **No `field` argument on `@can`.** Spread `canUser.fields(...)` into a type's entry instead.
