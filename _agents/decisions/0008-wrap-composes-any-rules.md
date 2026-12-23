---
status: accepted
date: 2026-08-26
decision-makers: the owner
---

# `wrap` composes any rules; `chain` stays checkable-only

## Context and Problem Statement

Argument scoping and post-execution rules are plain rules: they decide by running the resolver, so the
combinators reject them. Apps still need to stack them with other rules, for example a check, then scoping, then
an `onResult` re-check of the rows that came back.

## Considered Options

| Option | Why not |
|---|---|
| A separate `wrap(...rules)` that nests any rules as middleware, outermost first, and returns a plain `Rule` | Chosen |
| Let `chain` take a non-checkable last operand | Its return type would depend on its operands, so `and(chain(a, b), c)` would compile or not by what was passed; and it could never extend to `or`, `race` or `not` |

## Decision Outcome

Chosen option: "`wrap`", because every operand and every result of a combinator stays checkable, and the
return type of `wrap` says plainly that you have left combinator territory.

### Consequences

* Good, because `wrap` can stack `scopeArgs` with `onResult`, narrowing the query and then re-checking its rows.
* Good, because `wrap` re-advertises every scoping target beneath it, so applying the map still checks that each
  target argument exists.
* Bad, because two spellings exist for the all-checkable case; the docs point at `chain`, which skips the
  resolver nesting.
