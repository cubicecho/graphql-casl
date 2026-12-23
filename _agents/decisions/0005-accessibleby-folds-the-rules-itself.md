---
status: accepted
date: 2026-08-26
decision-makers: the owner
---

# Row filtering lives in the runtime, and `accessibleBy` folds the rules itself

## Context and Problem Statement

A rule gates a whole field, which is the wrong shape for a list: `notes` should return the rows the caller may
read, not fail because one row is off-limits. `@casl/mongoose` answers this with `accessibleBy` over CASL's
`rulesToQuery`, but that helper exists on `@casl/ability` 6 and was replaced by `rulesToCondition` and
`rulesToAST` in 7, and the peer range is `>=6`.

## Considered Options

| Option | Why not |
|---|---|
| `accessibleBy(ability, action, subject, adapter?)` in this package, folding the ability's rules itself, with a `FilterAdapter` for other dialects | Chosen |
| A separate package | One function needing no new dependency costs consumers more as a package than it saves |
| Build on CASL's `rulesToQuery` | Gone in `@casl/ability` 7, which the peer range allows |
| A factory bound to the subject map, like `createCan` | The ability already carries the subject map, so a factory would only repeat it |
| Ship adapters for Prisma, drizzle and others | Couples the library to other libraries' query shapes; they are documented as recipes instead |

## Decision Outcome

Chosen option: "fold in this package", because it needs no dependency and works on every CASL version in the
peer range. The fold mirrors CASL's: rules come highest priority first, each `can` becomes an `or` branch
bounded by the `cannot`s that outrank it, and an unconditioned `cannot` ends the walk. `null` means deny-all.

### Consequences

* Good, because the library stays a gate by default; the filter is a helper a resolver calls, not something
  applying permissions does behind its back.
* Good, because a test cross-checks the filter against `ability.can` row by row, so the two can't drift.
* Bad, because the fold has to keep matching CASL's priority semantics by hand.
* Revisit if the peer range drops `@casl/ability` 6 and CASL's own helper covers the same ground.
