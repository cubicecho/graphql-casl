---
status: accepted
date: 2026-08-27
decision-makers: the owner
---

# The codegen plugin emits `subjectsOf` and never reads the schema

## Context and Problem Statement

The plugin first listed the schema's object types itself (excluding root and introspection types, sorting
them) to build the subject-name namespace. That duplicated, at build time, what the subject map type already
knows, and could disagree with it.

## Considered Options

| Option | Why not |
|---|---|
| Emit `subjectsOf<AppSubjectMap>()`, which reads the names off the subject map at the type level | Chosen |
| Keep walking the schema in the plugin | Two derivations of one list, which can drift |
| Also generate the app's rule factory (`createCan`) or a permissions map skeleton | The rule factory needs the app's context and authentication check, which only app code knows; the skeleton was offered and not wanted |

## Decision Outcome

Chosen option: "emit `subjectsOf`", because the subject names then come from the same generated resolver types
as the subject map, and the plugin's output depends only on its config.

### Consequences

* Good, because the plugin has no schema logic left to get wrong.
* Bad, because `createSubjects`, the earlier form, stays exported as a deprecated alias until a major version.
* Revisit if the bindings need something the resolver types don't carry.
