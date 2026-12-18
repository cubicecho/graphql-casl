---
status: accepted
date: 2026-06-18
decision-makers: the owner
---

# Subjects are identified by `__typename`

## Context and Problem Statement

CASL has to tell which subject an object is, both when the builder narrows a rule's conditions and when
`can()` checks an object. CASL's `TaggedInterface` accepts `__caslSubjectType__`, `kind` or `__typename` as the
tag, but only when the tag is required; GraphQL codegen emits `__typename` as optional.

## Considered Options

| Option | Why not |
|---|---|
| Tag objects with a required, narrowed `__typename` (`createTyped`) | Chosen |
| CASL's `__caslSubjectType__` | A second tag beside the one GraphQL already puts on every object |
| CASL's `subject()` helper on every record, as `@casl/prisma` must | Wraps every record by hand |

## Decision Outcome

Chosen option: "a required `__typename`", because GraphQL objects already carry a schema-checked type name, and
CASL accepts it natively once it is required.

### Consequences

* Good, because the subject name is the schema's own type name, checked by the schema.
* Bad, because a model object without `__typename` (from the data layer, say) has to go through `createTyped`.
* Revisit if subjects ever come from classes rather than a subject map.
