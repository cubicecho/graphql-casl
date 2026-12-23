---
status: accepted
date: 2026-09-03
decision-makers: the owner
---

# Benchmarks run by hand and never gate CI

## Context and Problem Statement

The hot-path benchmarks are worth running in CI, on a machine that isn't a laptop, but on a shared runner their
numbers vary by 4–11% (rme) from run to run.

## Considered Options

| Option | Why not |
|---|---|
| A manual workflow (`workflow_dispatch`, optional name filter) that writes the results table to the job summary | Chosen |
| Run them on every push or pull request, with a threshold | Noise that size fails good changes and passes bad ones |

## Decision Outcome

Chosen option: "a manual workflow", because the numbers are useful to read and too noisy to gate on.

### Consequences

* Good, because a performance change can be measured in CI on demand.
* Bad, because nothing catches a slowdown automatically.
* Revisit if the benchmarks move to a dedicated, quiet runner.
