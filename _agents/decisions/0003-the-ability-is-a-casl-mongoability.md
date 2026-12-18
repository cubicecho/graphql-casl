---
status: accepted
date: 2026-06-18
decision-makers: the owner
---

# The ability is a CASL `MongoAbility`, with CASL's own condition matcher and no untyped path

## Context and Problem Statement

The first ability was untyped (`AppAbility` and `abilityOptions`): conditions were not checked against the
subject's fields. An intermediate design added a bespoke condition language with its own matcher, to get
per-subject typing. CASL's builder needs its conditions type to be a higher-kinded type for per-subject
narrowing, and `MongoQuery` already is one.

## Considered Options

| Option | Why not |
|---|---|
| A CASL `MongoAbility` built with `createMongoAbility`, its conditions typed per subject with `MongoQuery`, and CASL's `mongoQueryMatcher` | Chosen |
| A bespoke condition language and matcher (tried, then deleted) | Reimplemented CASL's typing machinery, and broke the JSON round-trip with other CASL consumers |
| Keep the untyped ability beside the typed one | Two ability paths, one of which checks nothing |
| CASL's `InferSubjects` over classes | The app already has a subject map from codegen; the mapped tuple over it is more direct |
| Field-type-aware operators, or Prisma-style conditions over ucast | Diverges from CASL's matcher; still open as an idea in `_agents/prisma-schema-typing.todo.txt` |

## Decision Outcome

Chosen option: "a CASL `MongoAbility`", because it gives conditions statically typed against each subject's
fields with the operators CASL users already know, and its rules are plain JSON that any CASL consumer reads.

### Consequences

* Good, because conditions use CASL's `$eq`, `$in`, `$gt` and so on, and stored rules round-trip unchanged.
* Good, because there is no untyped ability path to fall back to.
* Bad, because a strictly typed ability does not satisfy a plain `can(action: string, subject: unknown)` shape,
  so `packages/graphql-casl/src/ability.ts::AbilityLike` is loosened to `can(...args)` for the rule layer.
* Revisit if conditions need operators CASL's Mongo dialect can't express.
