<!-- AI agents: each package under packages/ has its own _agents/docs/ and ships an llms.txt; AGENTS.md is for work in this repo. -->

# graphql-casl

A monorepo for the `@vantreeseba/graphql-casl` toolkit — CASL permission rules
for GraphQL resolvers.

## Packages

| Package | Description |
|---|---|
| [`@vantreeseba/graphql-casl`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl/README.md) | The runtime: a `graphql-middleware` plugin for defining CASL permission rules on resolvers, with optional `/scoping`, `/envelop` and `/apollo` entry points. It also has [guides](https://github.com/cubicecho/graphql-casl/tree/main/packages/graphql-casl/docs/guides). |
| [`@vantreeseba/graphql-casl-codegen`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-codegen/README.md) | A GraphQL Code Generator plugin that emits subject bindings for your generated resolver types. |
| [`@vantreeseba/graphql-casl-directives`](https://github.com/cubicecho/graphql-casl/blob/main/packages/graphql-casl-directives/README.md) | `@can` / `@rule` SDL directives: declare permissions next to the schema and translate them into the runtime's `PermissionsMap`. |

## Development

This is an npm-workspaces monorepo.

```bash
npm install
npm run build        # build every package
npm test             # test every package
npm run typecheck    # type-check every package
npm run typecheck:tests
npm run check        # biome lint + format check (whole repo)
```

Run a script in a single package with `-w`:

```bash
npm run test -w packages/graphql-casl-codegen
```

Hot-path benchmarks live in `packages/graphql-casl/bench/` (`npm run bench -w packages/graphql-casl`).
In CI they run only on demand: the **Bench** workflow (Actions → Bench → Run workflow,
optional name filter) writes the results table to the job summary. They never run on
push or pull requests — the numbers are too noisy to gate on.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and
drive a single, repo-wide release via
[semantic-release](https://semantic-release.gitbook.io/): one version and tag for
the whole repo, with every package published together at that version.

## License

[MIT](https://github.com/cubicecho/graphql-casl/blob/main/LICENSE) © Benjamin Van Treese
