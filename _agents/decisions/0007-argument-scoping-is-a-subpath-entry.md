---
status: accepted
date: 2026-08-26
decision-makers: the owner
---

# Argument scoping is the `/scoping` subpath entry, and takes the app's rule factory

## Context and Problem Statement

With a generated CRUD schema (drizzle-graphql, Prisma or Pothos CRUD) the app owns no resolver to call
`accessibleBy` from: `notes(where:)` arrives fully formed, and the only seam is the arguments on the way in. A
rule can already rewrite the arguments it passes to `resolve`, so the missing piece was a helper that merges the
accessible filter into the field's own filter argument, plus leaf adapters to translate CASL's Mongo-style
conditions into the generated input's dialect.

## Considered Options

| Option | Why not |
|---|---|
| A `/scoping` subpath of the runtime with `scopeArgs(requireCan, action, subject, options)`; the condition walk and leaf adapters in the core | Chosen |
| A new package | The walk and the adapter union belong in the core, where `accessibleBy` uses them too |
| A method on the rule factory | Puts an optional feature back on the core surface |
| A free function taking a bare ability getter | Duplicates the authentication check and loses the per-request ability |
| Ship dialect adapters (drizzle-graphql, Prisma) | Ties the library to other libraries' generated input shapes; the drizzle-graphql adapter is a tested recipe in `packages/graphql-casl/test/recipes/` instead |

## Decision Outcome

Chosen option: "a `/scoping` subpath taking the rule factory", because nobody who doesn't import it pays for
it, and taking the rule factory reuses its authentication check and per-request ability through
`packages/graphql-casl/src/internal.ts::CAN_INTERNALS`.

### Consequences

* Good, because the core's `accessibleBy` gains leaf adapters too.
* Good, because deny-all throws by default, and `onDenyAll: 'nothing'` without an adapter `nothing()` fails
  when the rule is built, not at request time.
* Bad, because scoping requires adopting `createCan`.
* Bad, because scoping reaches only the field it guards: a generated relation field below it is not scoped
  (see `_agents/traps.md`).
* Nothing about this work is posted to drizzle-graphql's or any other issue tracker: the owner dropped that
  step, and the findings are in the recipe and the guides.
* Revisit if the same dialect adapter keeps being rewritten by apps.
