---
status: accepted
date: 2026-06-18
decision-makers: the owner
---

# The codegen plugin is a separate package in an npm-workspaces monorepo

## Context and Problem Statement

Apps had to hand-write the subject bindings (the subject map type, subject names, the tagger and the ability
builder) for their schema. A GraphQL Code Generator plugin could emit them, but it needs
`@graphql-codegen/plugin-helpers`, which runtime users should not have to install.

## Considered Options

| Option | Why not |
|---|---|
| A separate package, `@vantreeseba/graphql-casl-codegen`, beside the runtime in one npm-workspaces repo | Chosen |
| An entry point of the runtime package | Puts a build-time peer on every runtime user |
| A separate repository | The plugin's output must track the runtime's exports, and two repos let them drift |

## Decision Outcome

Chosen option: "a separate package in a monorepo", because codegen runs at build time with its own peers,
while its output has to change in step with the runtime it imports from.

### Consequences

* Good, because runtime users install nothing for codegen, and one change can update both packages.
* Bad, because the repo needs workspace-aware scripts, CI and releases.
* Revisit if the plugin starts needing a release cadence of its own.
