# Domain model

What graphql-casl is made of: its concepts, who may change them, and what always holds. This file lives at
`_agents/domain-model.md` and describes the code **as it is on this branch**. Proposed changes are `M` items in
`_agents/coding-standards-todos.md` and in the pull request that makes them; they are written in here by the
commit that makes them true. Use these terms, and only these, in code, tests, docs and reviews.

Code is named as a path from the repo root or as `path::Symbol`, never by a bare name, so tools can follow each
reference to the code.

## Purpose

Authorize each field of a GraphQL schema from the caller's CASL ability. Goals, users and non-goals are in
[vision.md](vision.md); where the code is, in [map.md](map.md).

## Flow

```mermaid
flowchart LR
  map[Permissions map] --> apply[Applied to a schema]
  apply --> field[Guarded field]
  ctx[Request context] --> ability[Ability]
  ability --> rule[Rule]
  field --> rule
  rule -->|allowed| resolver[Resolver]
  rule -->|denied| denial[Denial]
  ability --> filter[Accessible filter]
  filter --> resolver
```

- **Guard a field:** the app writes a permissions map, applies it to its schema, and each guarded field's rule
  decides from the request context, usually by asking the caller's ability, before (or, for a post-execution
  rule, after) the resolver runs.
- **Filter rows:** a resolver asks for the accessible filter for an action and subject and fetches only those
  rows; argument scoping does the same for a resolver it doesn't own, through the field's filter argument.
- **Keep rules in a database:** the app stores ability rules as JSON, validates them against the schema, and
  rebuilds the ability from them.

Dependencies point from specific to general: the integrations (`/envelop`, `/apollo`, `/scoping`) know the core;
the core knows nothing of them, nor of the app's types except through the generics it is given.

## Actors

Who can change things, and through what.

| Actor | Is | Reaches the system through | May change |
|---|---|---|---|
| App developer | The person wiring a GraphQL server | Code at startup: the permissions map, `createCan`, the ability builder, options | Everything: which rules guard which fields, how the ability is built, how denials are delivered |
| Caller | Whoever sent the GraphQL request | The request context the app builds | Nothing in the library: their ability decides what they may read or do, per request |
| Codegen | The GraphQL Code Generator plugin, at build time | `packages/graphql-casl-codegen/src/index.ts::plugin` | Only the generated subject bindings file |

## Lifecycles

### Guarded field resolution

```mermaid
stateDiagram-v2
  [*] --> RuleFound: the field is resolved, rule chosen by rule precedence
  RuleFound --> Allowed: the rule passes
  RuleFound --> Denied: the rule fails
  RuleFound --> Failed: the rule itself throws
  Allowed --> [*]: the resolver's value (or error) is returned
  Denied --> [*]: delivered by the denial mode
  Failed --> [*]: the field is denied; its error is replaced by the fallback error, unless debug
```

A field with no rule (no entry, wildcard or fallback rule covers it) resolves unguarded. A post-execution rule
(`onResult`) runs the resolver first and then decides on the value it returned. The error control wrapper
(`packages/graphql-casl/src/errorControl.ts::withErrorControl`) tells a denial, a rule failure and a resolver
error apart.

### Granted scope

A scope is granted when a field wrapped by `grants` has passed its rule and returned objects; it is attached to
each returned object for the rest of the request (keyed off the context) and ends with the request.

## Invariants

| Invariant | Enforced by |
|---|---|
| When a permissions map names a type or field the schema does not have, applying it shall throw a `PermissionsError` listing every problem at once. | `packages/graphql-casl/src/mapValidation.ts::validated`. Tests: `packages/graphql-casl/test/applyPermissions.test.ts` (validation). |
| When two interfaces both give a rule for a field of one implementor, and the implementor gives none, applying the map shall throw. | `packages/graphql-casl/src/mapValidation.ts`. Tests: `packages/graphql-casl/test/applyPermissions.test.ts` ("rejects a field two interfaces both cover"). |
| At most one rule shall guard a field, chosen in the order `T.f`, `I.f`, `T['*']`, `I['*']`, `'*'.f`, `'*'['*']`, fallback rule; with no fallback rule, a field none of them covers resolves unguarded. | `packages/graphql-casl/src/rulePrecedence.ts::ruleForField`. Tests: `packages/graphql-casl/test/applyPermissions.test.ts` (wildcard precedence, interfaces). |
| Introspection fields shall never be guarded. | `packages/graphql-casl/src/applyPermissions.ts`. Tests: `packages/graphql-casl/test/applyPermissions.test.ts` ("leaves introspection working even when it denies everything"). |
| When a combinator is given an operand that is not a checkable rule, it shall throw when it is built, naming the operand. | `packages/graphql-casl/src/combinators.ts`. Tests: `packages/graphql-casl/test/combinators.test.ts`, `packages/graphql-casl/test/permissions.test.ts` ("refuses an onResult rule as a combinator operand"). |
| When an `onResult` rule guards a root mutation field, it shall deny before the resolver runs. | `packages/graphql-casl/src/createCan.ts::createCan`. Tests: `packages/graphql-casl/test/permissions.test.ts` ("refuses a root mutation field before the resolver runs"). |
| When the caller is not authenticated, a `createCan` rule shall deny with `Not authenticated`; when the ability refuses, with `Forbidden` (or the `because` reason of the matching `cannot`). | `packages/graphql-casl/src/rules.ts::NOT_AUTHENTICATED`, `packages/graphql-casl/src/rules.ts::FORBIDDEN`. Tests: `packages/graphql-casl/test/permissions.test.ts`. |
| `createCan` shall build the ability once per request context, across every rule of that factory. | `packages/graphql-casl/src/createCan.ts::createCan` (a `WeakMap` keyed on the context). Tests: `packages/graphql-casl/test/permissions.test.ts` (ability memoization). |
| When no rule permits the action on the subject, `accessibleBy` shall return `null`, meaning deny-all, never "no filter". | `packages/graphql-casl/src/accessibleBy.ts::accessibleBy`. Tests: `packages/graphql-casl/test/accessibleBy.test.ts` ("returns null when no rule permits the action"), and a row-by-row cross-check against `ability.can`. |
| A granted scope shall cover only the objects the granting field returned, never what they lead to. | `packages/graphql-casl/src/grants.ts::grants`. Tests: `packages/graphql-casl/test/grants.test.ts` ("does not inherit transitively"). |
| `accept` shall always allow and `deny` shall always deny with `Forbidden`, without running the resolver. | `packages/graphql-casl/src/rules.ts::accept`, `packages/graphql-casl/src/rules.ts::deny`. Tests: `packages/graphql-casl/test/permissions.test.ts`. |

## Glossary

### Permissions

#### Permissions map

The table that says which rule guards which field: keyed by type (or interface, or `'*'`), then by field (or
`'*'`). A rule given for a whole type is shorthand for that type's `'*'`. Owner:
`packages/graphql-casl/src/rules.ts::PermissionsMap`; validated by
`packages/graphql-casl/src/mapValidation.ts::validatePermissions`.

#### Rule

What guards one field: it either lets the resolver run or denies. Owner:
`packages/graphql-casl/src/rules.ts::Rule`, a `graphql-middleware` middleware function.

#### Checkable rule

A rule that decides without running the resolver, so it can be combined with others and cached. Owner:
`packages/graphql-casl/src/rules.ts::CheckableRule`, built by `packages/graphql-casl/src/rules.ts::rule`;
`accept` and `deny` are the always-pass and always-fail ones.

#### Combinator

Joins checkable rules into one: `and`, `or`, `not`, `chain`, `race`. `wrap` stacks any rules, checkable or not,
and gives a plain rule. Owner: `packages/graphql-casl/src/combinators.ts`.

#### Rule precedence

Which of the map's entries guards a field when several could: the field's own entry, then an interface's
entry for that field, then the type's wildcard, the interface's wildcard, the map-wide wildcards, and last the
fallback rule. Owner: `packages/graphql-casl/src/rulePrecedence.ts::ruleForField`.

#### Fallback rule

The rule for every field nothing else covers; `deny` makes the whole schema deny-by-default. Owner:
`packages/graphql-casl/src/applyPermissions.ts::ApplyPermissionsOptions` (`fallbackRule`).

#### Applying permissions

Binding a permissions map to a schema, so its rules run when fields resolve: up front with `applyPermissions`,
or as resolvers are handed over with the envelop plugin. Owner:
`packages/graphql-casl/src/applyPermissions.ts::applyPermissions`,
`packages/graphql-casl/src/applyPermissions.ts::resolvePermissions` (shared with
`packages/graphql-casl/src/envelop.ts::useGraphQLCasl`).

### Abilities

#### Ability

What a caller may do, as CASL rules: an action on a subject, optionally with conditions on its fields. Owner:
`packages/graphql-casl/src/graphqlAbility.ts::GraphQLAbility`, a CASL `MongoAbility`, built with
`packages/graphql-casl/src/graphqlAbility.ts::createGraphQLAbility`.

#### Action

What is being done to a subject: `create`, `read`, `update`, `delete`, or `manage` for all of them. Owner:
`packages/graphql-casl/src/ability.ts::Action`, `packages/graphql-casl/src/ability.ts::Actions`.

#### Subject

The kind of thing an ability rule is about, named by a GraphQL object type (`Note`, `User`); an object is
recognised by its `__typename`. Owner: `packages/graphql-casl/src/schemaTypes.ts::SubjectName`,
`packages/graphql-casl/src/schemaTypes.ts::SubjectMap`; objects are tagged by
`packages/graphql-casl/src/subjects.ts::createTyped`.

#### Subject map

Every subject name with the shape of its object, derived from the app's generated resolver types. Owner:
`packages/graphql-casl/src/schemaTypes.ts::SubjectMap`; the names as values by
`packages/graphql-casl/src/subjects.ts::subjectsOf` (alias: `createSubjects`, deprecated).

#### Conditions

Limits on an ability rule, written with CASL's MongoDB-style operators (`$eq`, `$in`, `$gt`, …) against the
subject's fields, and checked at compile time against them. Owner: CASL's `MongoQuery`, typed in
`packages/graphql-casl/src/graphqlAbility.ts::GraphQLAbilities`.

#### Stored rules

Ability rules kept as plain JSON (in a database, say) and turned back into an ability at startup, after
checking them against the schema. Owner: `packages/graphql-casl/src/graphqlAbility.ts::GraphQLRule`,
`packages/graphql-casl/src/graphqlAbility.ts::buildGraphQLAbility`,
`packages/graphql-casl/src/validateGraphQLRules.ts::validateGraphQLRules`.

#### Bare-subject check

Asking whether an action is possible on a subject at all, with no object to check conditions against; a rule
granted only under conditions makes it pass for everyone. Owner:
`packages/graphql-casl/src/createCan.ts::UnconditionedSubjectMode` (warn, throw or allow).

### Rules from the ability

#### Rule factory

The app's own rule maker, bound to how its context gives an ability and tells an authenticated caller: it
builds rules that ask the ability before the resolver (`canUser(action, subject, getSubjectData?)`), per field
of a type (`.fields`), or on the resolver's result (`.onResult`). Owner:
`packages/graphql-casl/src/createCan.ts::createCan`, returning
`packages/graphql-casl/src/createCan.ts::RequireCan`.

#### Post-execution rule

A rule that runs the resolver and checks the ability against the value it returned, instead of against the
arguments the caller sent. Owner: `packages/graphql-casl/src/createCan.ts::RequireCanOnResult`.

#### Granted scope

A name a field puts on the objects it returned once its rule has passed, so their own fields can pass on it
without asking the ability again, for the rest of the request. Owner:
`packages/graphql-casl/src/grants.ts::grants`, `packages/graphql-casl/src/grants.ts::granted`.

#### Argument validation

A rule that checks a field's arguments against a Standard Schema (zod, valibot, …) and hands the resolver the
parsed arguments, or denies with `BAD_USER_INPUT`. Owner:
`packages/graphql-casl/src/validateArgs.ts::validateArgs`.

### Rows

#### Accessible filter

A query filter, built from the ability's rules for one action and subject, that matches exactly the rows the
caller may reach; `null` means none. Owner: `packages/graphql-casl/src/accessibleBy.ts::accessibleBy`,
`packages/graphql-casl/src/accessibleBy.ts::AccessibleFilter`.

#### Filter adapter

Translates an accessible filter into another query dialect (Prisma, drizzle-graphql). A skeleton adapter
rewrites only the `and` / `or` around the conditions; a leaf adapter rewrites each single condition too.
Owner: `packages/graphql-casl/src/conditions.ts::FilterAdapter`,
`packages/graphql-casl/src/conditions.ts::SkeletonAdapter`, `packages/graphql-casl/src/conditions.ts::LeafAdapter`.

#### Argument scoping

A rule that merges the accessible filter into a field's own filter argument (by default `where`) before the
resolver runs, so a generated resolver returns only what the caller may reach. Owner:
`packages/graphql-casl/src/scoping.ts::scopeArgs`.

### Denials

#### Denial

A rule's refusal to let a field resolve, as opposed to a failure of the rule itself or an error from the
resolver. Owner: `packages/graphql-casl/src/rules.ts::DenialKind`; told apart by
`packages/graphql-casl/src/errorControl.ts::withErrorControl`.

#### Denial mode

What a denied field gives back: an error (`reject`), `null` or `[]` with the denial reported the way Apollo
Router does (`filter`), or `null` or `[]` with nothing reported (`mask`). Owner:
`packages/graphql-casl/src/denials.ts::DenialMode`; `strict: true` selects `filter`.

#### Denial report

Where filtered denials are reported: in the response's `errors`, or in `extensions.authorizationErrors`.
Denials a field can't carry itself are held for the request and added by `reportDenials`. Owner:
`packages/graphql-casl/src/denials.ts::DenialReport`, `packages/graphql-casl/src/denials.ts::reportDenials`,
`packages/graphql-casl/src/apollo.ts::reportDenialsPlugin`.

#### Error control

The options that decide what a caller sees for a denial, a rule failure and a resolver error: a fallback error
for denials that named none, whether resolver errors pass through, and debug. Owner:
`packages/graphql-casl/src/errorControl.ts::ErrorControl`.

### Codegen

#### Subject bindings

The generated file that binds the library's helpers to one app's schema: its subject map type, the subject
names, the tagger and the ability builder. Owner: `packages/graphql-casl-codegen/src/index.ts::plugin`.

### Internals

#### Scope info

The mark `scopeArgs` leaves on its rule so applying the map can check that the target argument exists. Owner:
`packages/graphql-casl/src/internal.ts::SCOPE_INFO`.

#### Can internals

The private handle a rule factory hangs on itself, so `scopeArgs` can reuse its authentication check and
per-request ability. Owner: `packages/graphql-casl/src/internal.ts::CAN_INTERNALS`.

#### Supertypes

For each object type, the interfaces and unions whose map entries it inherits. Owner:
`packages/graphql-casl/src/rulePrecedence.ts::Supertypes`.

## Explain test

An app developer writes a permissions map that gives a rule to each field of their schema, by type, interface
or wildcard, with a fallback rule for the rest, and applies it to the schema, which reports every mismatch at
once. When a field resolves, rule precedence picks its one rule. Most rules come from the app's rule factory,
which asks the caller's ability, built once per request, whether the action is allowed on the subject, before
or after the resolver runs; checkable rules combine with combinators, and a granted scope lets a list's rows
skip asking again. A denial is delivered by the denial mode and error control. For lists, the same ability
gives an accessible filter, which a filter adapter turns into the data layer's dialect, or which argument
scoping merges into a generated resolver's own filter. Stored rules let the ability live in a database, and
codegen writes the subject bindings that keep all of it typed against the schema.
