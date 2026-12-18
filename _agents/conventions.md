# Conventions

How graphql-casl does things where the shared standards don't decide, or where it decides differently. This
file lives at `_agents/conventions.md`. `AGENTS.md` links to it, which makes these the project's written rules:
they override the `coding-standards` preferences for this project.

## Exceptions to the shared standards

| Rule | This project instead | Why |
|---|---|---|
| P21 (folders by concept) | The runtime's `packages/graphql-casl/src/` is flat: one module per concept, no subfolders, and its tests are one file per module in `packages/graphql-casl/test/` | Each subpath entry is one module that `package.json` `exports` names directly, and the library is small enough that a folder per concept would hold one file each |
| P31 (errors crossing a trust boundary) | By default an error thrown by the resolver of a permitted field reaches the client unchanged (`allowExternalErrors: true`); masking is opt-in, or `strict: true` | Masking by default would silently swallow resolver errors for existing users; the default flips only at a major version. The app owns the trust boundary |

## Dependencies

Which library does each job, so a change doesn't add a second one for the same job. The runtime has no runtime
dependencies: everything it needs is a peer.

| Job | Use | Avoid | Why |
|---|---|---|---|
| Abilities and conditions | `@casl/ability >=6` (peer) | A condition language or matcher of our own | [0003](decisions/0003-the-ability-is-a-casl-mongoability.md) |
| Running rules around resolvers | `graphql-middleware >=6` (peer), on `graphql >=16` (peer) | Another middleware layer, or a second enforcer | One enforcer; `/envelop` reuses its rule lookup |
| The envelop integration | `@envelop/core >=5`, `@envelop/on-resolve >=7` (optional peers) | Making them required | [0009](decisions/0009-integrations-are-subpath-entries.md) |
| The Apollo integration | Nothing: `packages/graphql-casl/src/apollo.ts` is typed against a structural slice of Apollo's plugin contract | `@apollo/server` as a dependency or peer; it is a devDependency for the tests only | [0009](decisions/0009-integrations-are-subpath-entries.md) |
| Argument validation | The Standard Schema interface, vendored in `packages/graphql-casl/src/validateArgs.ts` | Depending on zod, valibot, yup or any validator; zod is a devDependency for the tests only | Apps bring their own validator |
| The codegen plugin | `@graphql-codegen/plugin-helpers >=5`, `graphql >=16` (peers); the runtime as an optional peer, imported by the generated code | Reading the schema in the plugin | [0002](decisions/0002-codegen-emits-bindings-without-reading-the-schema.md) |
| Tests | Vitest; `@graphql-tools/schema` to build test schemas; `@envelop/testing` | Jest | |
| Lint and format | Biome, one root `biome.json` for the whole repo | ESLint, Prettier | |
| API reference | TypeDoc with `typedoc-plugin-markdown` and `typedoc-github-wiki-theme` | | Published to the wiki |
| Agent docs | `@cubicecho/agent-docs` (`llms`, `check`) | | |
| Releases | semantic-release at the root, with `@semantic-release/exec` | semantic-release-monorepo | [0010](decisions/0010-one-repo-wide-version.md) |

## House rules

- Tests live in each package's `test/`, beside `src/`; whole-schema tests go in `test/integration/`.
- Each package's `vitest.config.ts` dedupes and inlines `graphql` so it loads as one instance (see
  [traps.md](traps.md)).
- `packages/graphql-casl/test/recipes/` holds copy-paste recipes with their tests. They are not exports.
- Benchmarks never gate CI ([0011](decisions/0011-benchmarks-never-gate-ci.md)).
- How to use each package is in its `_agents/docs/`, which ships in the package. `agent-docs llms` indexes the
  pages and the exports into `llms.txt` at pack time; git does not track it.
- The runtime's longer guides are one page per topic under `packages/graphql-casl/docs/guides/`, linked from
  the README's Guides index and from `packages/graphql-casl/_agents/docs/guides.md` with absolute GitHub URLs,
  since the README and the pages are published to npm and `docs/` is not.
- The first sentence of a doc comment is the export's line in `llms.txt`, so it has to stand alone.
- Commits are Conventional Commits, `type(scope): summary`, imperative and under about 72 characters, with a
  body when the why isn't obvious, one logical change each. They drive the repo-wide release: `feat:` is a
  minor, `fix:` a patch, a `BREAKING CHANGE:` footer a major; `chore:`, `docs:`, `test:` and `ci:` publish
  nothing. A scope is optional (`feat(codegen): …`).
