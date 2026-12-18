# Vision

What graphql-casl is for. This file lives at `_agents/vision.md`. It is the owner's statement of purpose:
change a goal or a non-goal only with their agreement. What the project is made of is in
[domain-model.md](domain-model.md); where its code is, in [map.md](map.md).

## Purpose

Put CASL permission rules on GraphQL resolvers, so a TypeScript GraphQL server authorizes each field from one
statically typed ability, without the library knowing anything about the app's schema or auth.

## Who uses it

| Who | Uses it to |
|---|---|
| A developer building a GraphQL server on `graphql-middleware`, envelop (GraphQL Yoga, Hive Gateway) or Apollo Server | Guard fields with a permissions map whose rules come from the caller's CASL ability |
| The same developer, at build time | Generate the subject bindings for their schema with the codegen plugin, instead of writing them |
| An app that keeps permissions in a database | Store ability rules as JSON, check them against the schema, and rebuild the ability at startup |

## Goals

- One permissions map guards every field, with deny-by-default available and every mistake in the map reported
  against the schema before the server starts.
- Subject names, fields and conditions are checked at compile time against the app's generated resolver
  types.
- The same ability rules that gate a field also filter rows (`accessibleBy`) and scope a generated resolver's
  own filter argument (`/scoping`), so a list returns what the caller may read instead of failing.
- Rules are plain JSON, so they can live in a database.
- The same map works on `graphql-middleware`, envelop and Apollo Server.
- An unkept promise is worse than a missing feature: an option is shipped only when it does what it says, and a
  silent failure is turned into a loud one or documented.

## Non-goals

What it deliberately does not do, and what does it instead.

- Not an authentication layer, and not where an app's ability logic lives: the app builds its own ability and
  says how a caller is authenticated; the library never hardcodes a domain type name.
- Not a policy engine and not data-layer security: a rule can await an external policy service (OpenFGA,
  Cerbos, OPA), and ownership enforced in the database (Postgres RLS, Hasura, PostGraphile) is stronger than any
  resolver gate, with this library as defence in depth on top.
- No query cost, depth or rate limiting: use GraphQL Armor, graphql-query-complexity or graphql-depth-limit.
- No SDL directives: permissions are built at runtime from the map
  ([0012](decisions/0012-no-sdl-directives.md)).
- No untyped ability, and no second condition language beside CASL's
  ([0003](decisions/0003-the-ability-is-a-casl-mongoability.md)).
- No runtime dependencies, and no dependency on a data layer: dialect adapters are documented recipes, not
  shipped packages.

## Stage

In use: published on npm and released from every `feat:` and `fix:`. A change to a public signature, an output
or a default is a semver decision, and defaults that would break callers if flipped (`onDeny: 'reject'`,
`allowExternalErrors: true`) wait for the next major version; `strict: true` opts into those defaults today.
