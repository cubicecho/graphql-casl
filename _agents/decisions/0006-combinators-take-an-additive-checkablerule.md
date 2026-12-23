---
status: accepted
date: 2026-08-26
decision-makers: the owner
---

# Combinators work on an additive `CheckableRule`, not a redefined `Rule`

## Context and Problem Statement

Combining rules (`and`, `or`, `not`, `chain`, `race`, as graphql-shield has) needs each operand to decide
without running the resolver. A `Rule` is `graphql-middleware` middleware: it decides by calling `resolve` or
throwing, so it cannot be evaluated speculatively.

## Considered Options

| Option | Why not |
|---|---|
| Add `CheckableRule`, a `Rule` that also carries a pure `check`, built by `rule(check, options)`; combinators take and return it | Chosen |
| Redefine `Rule` as a shield-style predicate | Breaking: every hand-written rule stops compiling, and `accept` / `deny` change signature |
| Let combinators accept any rule and degrade at request time | A silent failure; a non-checkable operand has to fail loudly when the combinator is built |

## Decision Outcome

Chosen option: "an additive `CheckableRule`", because existing middleware rules keep working with no major
version, and `createCan`'s pre-execution rules were already pure predicates, so they gain composition, caching
and error control for free. A check's result is `true` (resolve), `false` (the fallback error), a string (that
message) or an `Error` (thrown).

### Consequences

* Good, because `accept` and `deny` are checkable, so they compose.
* Good, because a non-checkable operand (hand-written middleware, `onResult`, `grants`, `scopeArgs`) is
  rejected by name when the combinator is built.
* Bad, because two rule kinds coexist, and the docs have to say which one you get.
* Revisit at a major version, if the two kinds cost more than the break would.
