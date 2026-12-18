# Conventions

The invariants of this repo and why each holds. [AGENTS.md](../AGENTS.md) has the commands and boundaries.

- [Library](#library)
- [Dependencies](#dependencies)
- [Tests and benchmarks](#tests-and-benchmarks)
- [Documentation](#documentation)
- [Commits](#commits)
- [CI and releases](#ci-and-releases)

## Library

- All exports go through `src/index.ts`, except the runtime's optional subpath entries (`/scoping`,
  `/envelop`, `/apollo`), which none of the main entry pulls in.
- The library is **schema-agnostic**: type helpers (`SubjectName`, `SubjectMap`, `ArgsOf`, `ParentOf`,
  `ContextOf`) are derived from the consumer's generated `Resolvers` / `ResolversTypes`. Never hardcode
  domain type names in the library.
- Subjects are detected by `__typename`: `createTyped()` tags objects with a required, narrowed
  `__typename`, which CASL's `TaggedInterface` natively accepts (so no `__caslSubjectType__` is used).
- `GraphQLAbility<SubjectMap>` is a CASL `MongoAbility` (built via `createMongoAbility`, so conditions use
  CASL's mongo-query operators `$eq`/`$in`/`$gt`/… and its built-in `mongoQueryMatcher`);
  `createGraphQLAbility` gives statically-typed `can`/`cannot` conditions via a `__typename`-tagged subject
  tuple. There is no untyped ability path.
- Rules are plain JSON: persist `builder.rules` / `ability.rules` and rehydrate with
  `buildGraphQLAbility(rules)` (for DB-backed, cached-at-startup authorization).
- `createCan` / `subjectsOf` / `createTyped` are factories bound to the consumer's context shape and
  ability builder. Keep auth/ability logic out of the library core.
- `accept` and `deny` are the always-pass / always-fail rule primitives.
- Rules gate a whole field; `accessibleBy` is the row-level counterpart, handing a resolver a query filter
  instead. Its `null` return means deny-all, not "no filter".
- A failed auth check throws `Not authenticated`; a failed ability check throws `Forbidden`.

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

## CI and releases

Four GitHub Actions workflows:

- **`.github/workflows/test.yml`** runs on every push: biome check, build, agent docs and package contents,
  typecheck, test, coverage (all via root scripts that fan out to workspaces), then publishes TypeDoc from
  `packages/graphql-casl/docs/api/` to the wiki on `main`.
- **`.github/workflows/release.yml`** runs after **Test** succeeds on `main`, then runs
  `npx semantic-release` once at the repo root.
- **`.github/workflows/bench.yml`** is manual (`workflow_dispatch`) only: it runs the hot-path benchmarks
  and publishes the table to the job summary. Never a gate.
- **`.github/workflows/pages.yml`** builds `site/` and deploys it to GitHub Pages
  (https://cubicecho.github.io/graphql-casl/) on a push to `main` that touches `site/**` or the workflow.
  It comes from [cubesite](https://github.com/cubicecho/cubesite), as do `site/src/css/cubesite.css`,
  `site/src/assets/` and `site/src/_includes/mark.njk`: don't hand-edit those; re-sync them with cubesite's
  `scripts/scaffold.mjs --theme`. Biome skips the vendored CSS and SVGs.

Releases use a **single, repo-wide version** ([semantic-release](https://semantic-release.gitbook.io/) at
the root, `.releaserc.json`): one `v${version}` git tag and one GitHub release drive the version, and
`@semantic-release/exec` bumps and publishes **every** workspace together (`npm version … --workspaces`,
then one `npm publish -w` per package, each running that package's `prepack`). Even a package with no
changes ships at the new shared version. The root `package.json` is `private`, so only the public
sub-packages publish.

- npm authenticates by OIDC trusted publishing (`id-token: write`), so there is no npm token. Every package
  needs its own trusted-publisher entry on npm, naming `release.yml` exactly. `GITHUB_TOKEN` is provided by
  Actions.
- The plain `v${version}` tag format continues the existing `v0.x` tag history (no migration/seeding
  needed). Validate with `npx semantic-release --dry-run` at the root.
