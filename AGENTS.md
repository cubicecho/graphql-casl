# AGENTS.md

An npm-workspaces monorepo for the `@vantreeseba/graphql-casl` toolkit: CASL permission rules on GraphQL
resolvers.

## Commands

| | |
| --- | --- |
| `npm install` | installs every workspace |
| `npm run build` | compiles every package to its `dist/` with `tsc`; run it before typechecking or testing |
| `npm run check` | Biome lint and format check, single root config, whole repo |
| `npm run typecheck`, `npm run typecheck:tests` | sources, then tests |
| `npm test` | Vitest across all packages |
| `npm run coverage` | the same with coverage |
| `npm run docs` | the TypeDoc API reference, into `packages/graphql-casl/docs/api/` |
| `npm run llms` | writes each package's `llms.txt` from its pages and exports; gitignored |
| `npm run docs:check` | page sizes, links, the README pointer and what ships, per package and for the repo; run `llms` first |
| `npm run bench -w packages/graphql-casl` | the hot-path benchmarks |

Root scripts delegate to the packages via `--workspaces`. Target one with
`npm run test -w packages/graphql-casl-codegen`. Each package's `prepack` runs `build` and `llms`, so the
published `llms.txt` always matches.

## Stack

TypeScript 5 in strict mode, ESM only, Vitest, Biome, npm workspaces. The runtime has no runtime
dependencies. One repo-wide version, released by semantic-release at the root.

## Layout

| Path | Holds |
| --- | --- |
| `packages/graphql-casl/` | the runtime: a `graphql-middleware` plugin enforcing a `PermissionsMap`, plus the optional `/scoping`, `/envelop` and `/apollo` entries |
| `packages/graphql-casl-codegen/` | a GraphQL Code Generator plugin that emits subject bindings |
| `packages/*/src/`, `packages/*/test/` | sources, one module per responsibility, and their tests |
| `packages/*/_agents/docs/` | pages for agents using that package; they ship with it |
| `packages/graphql-casl/docs/guides/` | the runtime's longer guides, one page per topic; they do not ship |
| `packages/graphql-casl/bench/` | benchmarks, never a gate |
| `site/` | the one-page project site (Eleventy, from cubesite), deployed to GitHub Pages; not a workspace, so `cd site && npm ci && npm run dev` |
| `_agents/` | conventions and notes for work in this repo |

## Always

- Run `npm run check`, `npm run build`, `npm run typecheck`, `npm run typecheck:tests` and `npm test` before
  a commit, and `npm run llms` and `npm run docs:check` after a docs change.
- Update `_agents/docs/` with an API change, and the guide that covers it. READMEs keep the pitch, the
  install, one quick start and links, all absolute.
- Use Conventional Commits, one logical change each. They drive the release, and any release publishes
  every package.
- Export through `src/index.ts`, or a subpath entry that the main one never imports.
- Read [`_agents/conventions.md`](_agents/conventions.md) before changing behaviour, and keep it true.

## Ask first

- A new dependency or peer, or a public API change.
- Moving `packages/graphql-casl/docs/guides/`.

## Never

- Import `src/envelop.ts` from `src/index.ts`, or give `/apollo` a dependency on `@apollo/server`.
- Hardcode domain type names in the library, or put auth or ability logic in its core.
- Add an untyped ability path, or a second enforcer.
- Gate CI on the benchmarks.
- Hand-edit or commit `llms.txt`, `_agents/docs/exports/` or `docs/api/`, write the version in prose, or
  edit the version or `CHANGELOG.md`; releases write those.

## Pointers

- [`_agents/conventions.md`](_agents/conventions.md): the invariants, peer dependencies, commits, CI and
  releases.
- Deferred work: `packages/graphql-casl/TODO.md` and `_agents/*.todo.txt`.
