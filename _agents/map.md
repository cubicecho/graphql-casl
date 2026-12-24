# Map

Where things are in graphql-casl. This file lives at `_agents/map.md` and describes the code as it is on this
branch. What the concepts are is in [domain-model.md](domain-model.md); why it is shaped this way, in
[decisions/](decisions/). Every path in it is written from the repo root, folders with a trailing slash.

## Packages

| Package | Is | Depends on |
|---|---|---|
| `packages/graphql-casl/` | The runtime, `@vantreeseba/graphql-casl`: a `graphql-middleware` plugin enforcing a permissions map, plus the optional `/scoping`, `/envelop` and `/apollo` entries | Peers only: `@casl/ability`, `graphql`, `graphql-middleware`; `@envelop/core` and `@envelop/on-resolve` as optional peers, for `/envelop` |
| `packages/graphql-casl-codegen/` | `@vantreeseba/graphql-casl-codegen`, a GraphQL Code Generator plugin that emits subject bindings | Peers: `@graphql-codegen/plugin-helpers`, `graphql`; the runtime as an optional peer, imported by the code it generates |

The root `package.json` is private: it holds the shared dev tooling and scripts that fan out to the workspaces.

## Folders

| Folder | Holds |
|---|---|
| `packages/graphql-casl/src/` | The runtime's sources, one module per concept (below) |
| `packages/graphql-casl/test/` | Its unit tests, grouped by feature through the public entries rather than one file per module (`permissions.test.ts` covers rules and `createCan`) |
| `packages/graphql-casl/test/integration/` | Tests that run a whole schema through `applyPermissions` |
| `packages/graphql-casl/test/recipes/` | Copy-paste recipes with their tests (the drizzle-graphql filter adapter); not exported |
| `packages/graphql-casl/bench/` | Hot-path benchmarks, never a gate |
| `packages/graphql-casl/docs/guides/` | The runtime's longer guides, one page per topic; they do not ship |
| `packages/graphql-casl-codegen/src/` | The codegen plugin, one module |
| `packages/graphql-casl-codegen/test/` | Its tests |
| `packages/*/_agents/docs/` | Pages for agents using that package; they ship with it |
| `_agents/` | Notes for work on this repo: these project notes, the coding-standards ledger and the `*.todo.txt` plans |
| `site/` | The one-page project site (Eleventy), scaffolded from [cubesite](https://github.com/cubicecho/cubesite); not an npm workspace, so it has its own lockfile |
| `.github/workflows/` | CI: test, release, bench, pages |

The runtime's modules in `packages/graphql-casl/src/`:

| Module | Holds |
|---|---|
| `packages/graphql-casl/src/index.ts` | The main entry: every public export but the subpath entries |
| `packages/graphql-casl/src/rules.ts` | The rule shape, checkable rules, `accept` / `deny`, the permissions map type |
| `packages/graphql-casl/src/combinators.ts` | `and`, `or`, `not`, `chain`, `race`, `wrap` |
| `packages/graphql-casl/src/rulePrecedence.ts` | Which map entry guards a field |
| `packages/graphql-casl/src/mapValidation.ts` | Checking a permissions map against the schema |
| `packages/graphql-casl/src/applyPermissions.ts` | The schema walk that binds a map to a schema, and its options |
| `packages/graphql-casl/src/errorControl.ts` | The wrapper that tells denials, rule failures and resolver errors apart |
| `packages/graphql-casl/src/denials.ts` | Denial modes, masks and the per-request denial report |
| `packages/graphql-casl/src/permissionsError.ts` | The error both validators report through |
| `packages/graphql-casl/src/ability.ts` | Actions and the minimal ability shape rules depend on |
| `packages/graphql-casl/src/graphqlAbility.ts` | The schema-typed CASL ability, its builder and stored-rule rehydration |
| `packages/graphql-casl/src/validateGraphQLRules.ts` | Checking stored ability rules against the schema |
| `packages/graphql-casl/src/schemaTypes.ts` | Type-only helpers derived from the app's generated resolver types |
| `packages/graphql-casl/src/subjects.ts` | Subject names and the `__typename` tagger |
| `packages/graphql-casl/src/createCan.ts` | The rule factory that asks the ability |
| `packages/graphql-casl/src/grants.ts` | Granted scopes |
| `packages/graphql-casl/src/validateArgs.ts` | Argument validation over Standard Schema, with the vendored spec interface |
| `packages/graphql-casl/src/accessibleBy.ts` | Folding ability rules into an accessible filter |
| `packages/graphql-casl/src/conditions.ts` | Filter adapters and the walk over CASL conditions |
| `packages/graphql-casl/src/internal.ts` | Marks shared between modules that must not import each other |
| `packages/graphql-casl/src/scoping.ts` | The `/scoping` entry: argument scoping |
| `packages/graphql-casl/src/envelop.ts` | The `/envelop` entry: the envelop plugin |
| `packages/graphql-casl/src/apollo.ts` | The `/apollo` entry: the Apollo Server plugin that reports denials |

## Architecture invariants

| Invariant | Enforced by |
|---|---|
| A consumer shall import the runtime only through `.`, `/scoping`, `/envelop` and `/apollo`. | `packages/graphql-casl/package.json` (`exports`). |

## Entry points

| Entry | Exposes |
|---|---|
| `packages/graphql-casl/src/index.ts` | `@vantreeseba/graphql-casl`: the permissions map, rules, the ability, `accessibleBy`, validation |
| `packages/graphql-casl/src/scoping.ts` | `@vantreeseba/graphql-casl/scoping`: `scopeArgs` |
| `packages/graphql-casl/src/envelop.ts` | `@vantreeseba/graphql-casl/envelop`: `useGraphQLCasl` |
| `packages/graphql-casl/src/apollo.ts` | `@vantreeseba/graphql-casl/apollo`: `reportDenialsPlugin` |
| `packages/graphql-casl-codegen/src/index.ts` | `@vantreeseba/graphql-casl-codegen`: the codegen `plugin` and `validate` |

## Outside systems

None at runtime: both packages are libraries, and the app owns every connection. CI publishes to npm, to
the repo's GitHub wiki and to GitHub Pages (below).

## Generated and vendored

Not edited by hand.

| Path | Made by | In git |
|---|---|---|
| `packages/*/dist/` | `npm run build` | No |
| `packages/graphql-casl/docs/api/` | `npm run docs` (TypeDoc) | No; published to the wiki |
| `packages/*/llms.txt` | `npm run llms`, and each package's `prepack` | No |
| `packages/*/_agents/docs/exports/` | `npm run llms` | No |
| `coverage/` | `npm run coverage` | No |
| `site/_site/` | `npm run build` in `site/` | No |
| `CHANGELOG.md`, the `version` in every `package.json` | semantic-release | Yes, committed by the release |
| `packages/graphql-casl/src/validateArgs.ts::StandardSchemaV1` | Vendored from the Standard Schema spec, as the spec intends | Yes |
| `site/src/css/cubesite.css`, `site/src/assets/`, `site/src/_includes/mark.njk`, `.github/workflows/pages.yml` | cubesite; re-sync the site's files with its `scripts/scaffold.mjs --theme`. Biome skips the CSS and SVGs | Yes |

## Deployment

| Environment | Runs on | Released by |
|---|---|---|
| npm | The npm registry, both packages at one shared version | `.github/workflows/release.yml`, after **Test** passes on `main` |
| API reference | The repo's GitHub wiki | `.github/workflows/test.yml`, on `main` |
| Project site | GitHub Pages, https://cubicecho.github.io/graphql-casl/ | `.github/workflows/pages.yml`, on `main` |

- **`.github/workflows/test.yml`** runs on every push: biome check, build, agent docs and package contents,
  typecheck, test, coverage (all via root scripts that fan out to the workspaces), then publishes TypeDoc from
  `packages/graphql-casl/docs/api/` to the wiki on `main`.
- **`.github/workflows/release.yml`** runs `npx semantic-release` once at the repo root (`.releaserc.json`). One
  `v${version}` tag and one GitHub release drive the version; `@semantic-release/exec` bumps every workspace
  (`npm version … --workspaces`) and runs one `npm publish -w` per package, each running that package's
  `prepack`. A package with no changes still ships at the new version. The plain `v${version}` tag continues
  the earlier `v0.x` tags. Validate with `npx semantic-release --dry-run` at the root.
- npm authenticates by OIDC trusted publishing (`id-token: write`), so there is no npm token. Every package
  needs its own trusted-publisher entry on npm naming `release.yml` exactly. `GITHUB_TOKEN` comes from Actions.
- **`.github/workflows/bench.yml`** is manual (`workflow_dispatch`, with an optional name filter): it runs the
  benchmarks and writes the table to the job summary.
- **`.github/workflows/pages.yml`** installs, builds and deploys `site/` on a push to `main` that touches
  `site/**` or the workflow, or by hand. No other workflow builds the site.
