# Conventions

The invariants of this repo and why each holds. [AGENTS.md](../AGENTS.md) has the commands and boundaries.

- [Dependencies](#dependencies)
- [Tests and benchmarks](#tests-and-benchmarks)
- [Documentation](#documentation)
- [Commits](#commits)

## Dependencies

- **graphql-casl peers:** `@casl/ability >=6`, `graphql >=16`, `graphql-middleware >=6`; no runtime
  dependencies. `@envelop/core >=5` and `@envelop/on-resolve >=7` are **optional** peers
  (`peerDependenciesMeta`): npm installs them only for consumers who import `/envelop`, which is how that
  entry point can have a real runtime requirement without the main entry point growing a dependency. Keep
  it that way: `src/index.ts` must never import `src/envelop.ts`, or `dist/index.d.ts` would reference
  `@envelop/core` for everyone. `/apollo` has no peer at all: it is typed against a minimal structural
  slice of Apollo's plugin contract, and `@apollo/server` is a devDependency for its tests only.
- **graphql-casl-codegen peers:** `@graphql-codegen/plugin-helpers >=5`, `graphql >=16`,
  `@vantreeseba/graphql-casl` (the runtime its generated code imports from).

## Tests and benchmarks

- Tests live in `test/` (parallel to `src/`); integration tests go under `test/integration/`.
- `vitest.config.ts` (per package) dedupes/inlines graphql so it loads as a single instance.
- `test/recipes/` holds copy-paste recipes with their tests. They are not public exports.
- `npm run bench -w packages/graphql-casl` runs the hot-path benchmarks. In CI they run only by hand:
  `.github/workflows/bench.yml` is `workflow_dispatch` (optional name-filter input) and writes the results
  table to the job summary. It never runs on push or PR, because the numbers are too noisy (rme 4-11%) to
  gate on.

## Documentation

- How to use each package is in its `_agents/docs/`, which ships in the package. `agent-docs llms` indexes
  the pages and the exports into `llms.txt` at pack time; git does not track it.
- The runtime's longer guides are one page per topic under `packages/graphql-casl/docs/guides/`, linked
  from the README's Guides index and from `_agents/docs/guides.md` with absolute GitHub URLs, since the
  README and the pages are also published to npm and `docs/` is not.
- The first sentence of a doc comment is the export's line in `llms.txt`, so it has to stand alone.
- TypeDoc (`npm run docs`) writes `packages/graphql-casl/docs/api/`: generated, not committed, and
  published to the GitHub Wiki by CI on `main`.

## Commits

- **Use Conventional Commits** (semantic commits) for every commit: `type(scope): summary`, e.g.
  `feat: add field-level rules`, `fix: handle null subject`, `docs: clarify README`, `test:`, `chore:`,
  `refactor:`, `ci:`.
- Keep the summary imperative and under ~72 characters; add a body when the why isn't obvious from the diff.
- One logical change per commit.
- Commit messages **drive the (repo-wide) release**: `feat:` triggers a minor bump, `fix:` a patch, and a
  `BREAKING CHANGE:` footer a major. `chore:`/`docs:`/`test:`/`ci:` do not publish. A scope is optional but
  useful for clarity (e.g. `feat(codegen): …`); versioning is unified, so any release publishes every
  package.
