---
status: accepted
date: 2026-06-19
decision-makers: the owner
---

# Every package releases at one repo-wide version

## Context and Problem Statement

Releases ran semantic-release-monorepo once per package, from a matrix. The jobs raced each other when pushing,
the per-package config files multiplied, and each package's version drifted from the others while the codegen
package's output depends on the runtime's exports.

## Considered Options

| Option | Why not |
|---|---|
| One semantic-release run at the repo root, one `v${version}` tag, every workspace bumped and published together | Chosen |
| Per-package versions with semantic-release-monorepo | Push races between jobs, a config per package, and versions that say nothing about which runtime a codegen release matches |

## Decision Outcome

Chosen option: "one repo-wide version", because the packages are released and used together, and one run has
nothing to race. The plain `v${version}` tag continues the earlier `v0.x` tags with no migration.

### Consequences

* Good, because one version names a matching set of packages.
* Bad, because a package with no changes still ships at every new version, and any `feat:` or `fix:` anywhere
  releases them all.
* Revisit if a package needs to version on its own.
