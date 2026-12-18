---
status: accepted
date: 2026-08-27
decision-makers: the owner
---

# Integrations are subpath entries of the runtime, with optional peers

## Context and Problem Statement

The envelop plugin was first a separate package, `@vantreeseba/graphql-casl-envelop`, sitting on
`resolvePermissions` from the runtime. It needed its own release target, config and npm trusted publisher, and
had never been published. The main entry has no runtime dependencies, and an integration must not change that.

## Considered Options

| Option | Why not |
|---|---|
| Subpath entries of the runtime (`/envelop`, `/apollo`, like `/scoping`); their peers optional in `peerDependenciesMeta`; `/apollo` typed against a structural slice of Apollo's plugin contract, with no peer at all | Chosen |
| A package per integration | A release target, config and npm bootstrap each, for a few hundred lines on top of the runtime |
| Required peers for `@envelop/*` | Every runtime user would install envelop |
| `@apollo/server` as a peer of `/apollo` | A dependency on Apollo for a plugin that needs only the shape of one hook |

## Decision Outcome

Chosen option: "subpath entries with optional peers", because the integrations share the runtime's internals
and release, and npm installs `@envelop/core` and `@envelop/on-resolve` only for apps that import `/envelop`.
`packages/graphql-casl/src/index.ts` never imports `packages/graphql-casl/src/envelop.ts`, or
`dist/index.d.ts` would reference `@envelop/core` for everyone.

### Consequences

* Good, because the main entry keeps no runtime dependencies, and integrations can't drift from the core.
* Bad, because a subpath is not discoverable on npm the way a package name is; `envelop` and `graphql-yoga` are
  in the runtime's keywords instead.
* Bad, because the main entry value-imports `graphql-middleware`, so envelop users still install it; moving
  `applyPermissions` behind its own subpath is breaking, and waits for a major version.
* Revisit if an integration needs a release cadence of its own.
