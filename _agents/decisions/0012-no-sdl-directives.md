---
status: accepted
date: 2026-11-30
decision-makers: the owner
---

# Permissions are built at runtime; there is no SDL directives package

## Context and Problem Statement

A `graphql-casl-directives` package put permissions in the schema's SDL. It was never published, and its place
in the release made every release fail after the first two packages went out.

## Considered Options

| Option | Why not |
|---|---|
| No directives: permissions come from the permissions map and the ability, built at runtime | Chosen |
| Fix and publish the directives package | Roles and permissions fixed in SDL can't come from a database or another source at runtime |

## Decision Outcome

Chosen option: "no directives", because roles and permissions should be built at runtime, from a database or
another source, rather than fixed in the schema.

### Consequences

* Good, because one way to declare permissions, and one less package to release.
* Bad, because an app that wants permissions beside its SDL writes the map in code.
* Revisit if apps need permissions declared in a schema they don't write in code.
