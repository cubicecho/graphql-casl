# Traps

Things in graphql-casl that have already caught someone. This file lives at
`_agents/traps.md`. Read the entries for the area you are about to change. When the code
is fixed so a trap can no longer happen, remove its entry.

## A consumer's boolean may be `undefined`

- **Symptom:** a caller with no user passes the authentication check.
- **Cause:** `isAuthenticated` and `ability.can` are typed `boolean`, but a context is often `any`, so
  `ctx.user?.active` reaches the check as `undefined`. `undefined === false` is false.
- **Avoid it by:** denying on any falsy answer from a function the consumer wrote (`!answer`).
- **Where:** `packages/graphql-casl/src/createCan.ts::createCan`

## A rule may call `resolve()` with no arguments

- **Symptom:** a rule nested in another gets no `parent` or `args`, and `canUser.fields` allows a field
  it should deny.
- **Cause:** every parameter of `ResolveFn` is optional, and `graphql-middleware` fills in the missing ones
  from the current call. Code that hands a rule its own `resolve` has to do the same.
- **Avoid it by:** defaulting each parameter to the current call's value.
- **Where:** `packages/graphql-casl/src/combinators.ts::wrap`,
  `packages/graphql-casl/src/envelop.ts::useGraphQLCasl`

## A resolved list is not always an array of records

- **Symptom:** a rule on the resolved value allows a row that a conditional `cannot` forbids.
- **Cause:** GraphQL accepts a list as any iterable, and its elements may be promises. A subscription's
  `subscribe` returns an async iterator. Tagging one of those as the subject gives an object with none of the
  record's fields, so no condition matches it.
- **Avoid it by:** passing the value through `settledResult` and `recordsIn` before looking at a record, and
  returning what `settledResult` returned, since a generator can only be read once.
- **Where:** `packages/graphql-casl/src/resolvedValue.ts::settledResult`

## A promise may be a function

- **Symptom:** a check that settles to `false` allows the field, or a rule on the resolved value returns a row
  it should deny.
- **Cause:** GraphQL awaits anything with a `then` method, functions included, and reads a function with
  `Symbol.asyncIterator` as a stream. A test that starts with `typeof value === 'object'` takes either for a
  plain value, and a function is truthy.
- **Avoid it by:** testing with `isThenable` or `isStream`, never by hand.
- **Where:** `packages/graphql-casl/src/rules.ts::isThenable`,
  `packages/graphql-casl/src/resolvedValue.ts::isStream`
Things in graphql-casl that have already caught someone. This file lives at `_agents/traps.md`. Read the entries
for the area you are about to change. When the code is fixed so a trap can no longer happen, remove its entry.

## Arguments a rule rewrites skip GraphQL input coercion

- **Symptom:** a misspelled or wrong-dialect filter injected by a rule reaches the resolver verbatim, with no
  GraphQL error; the data layer then throws something unrelated, or ignores the clause and returns unscoped
  rows.
- **Cause:** rules run after GraphQL has coerced the client's arguments, so arguments passed on to `resolve`
  are never checked against the field's input type.
- **Avoid it by:** testing any rule that rewrites arguments (`scopeArgs`, `validateArgs`, a filter adapter)
  against the real generated resolver, not a stub; make an adapter throw on anything its dialect can't express
  rather than drop it.
- **Where:** `packages/graphql-casl/src/scoping.ts::scopeArgs`, `packages/graphql-casl/src/conditions.ts::LeafAdapter`,
  `packages/graphql-casl/test/recipes/drizzleGraphql.ts`

## Argument scoping does not reach generated relation fields

- **Symptom:** a root field scoped with `scopeArgs` returns only the caller's rows, but a client walking a
  relation below it (`activityType { habits }`) gets another tenant's rows.
- **Cause:** drizzle-graphql's relation loader never reads the relation field's arguments, so a `where`
  injected there is silently ignored. Nothing in this library sees that traversal.
- **Avoid it by:** treating `/scoping` as a root-field mechanism: give each relation field its own rule (deny
  it, or authorize the parent), or scope in the data layer.
- **Where:** `packages/graphql-casl/src/scoping.ts::scopeArgs` · Tracked as: cubicecho/drizzle-graphql#37

## A bare-subject check passes for everyone under a conditions-only grant

- **Symptom:** a rule like `canUser('update', 'Note')` with no subject data lets every authenticated caller
  through, though the ability only grants `update` on their own notes.
- **Cause:** `ability.can(action, 'Note')` asks CASL whether the action is possible on some `Note`, not on this
  one, so a rule granted only under conditions answers yes.
- **Avoid it by:** giving the rule the object to check (`getSubjectData`, or `.onResult` to check what the
  resolver returned). `createCan` warns once per rule by default; tests that need the other behaviour set
  `onUnconditionedSubject`.
- **Where:** `packages/graphql-casl/src/createCan.ts::UnconditionedSubjectMode`

## `graphql` loaded twice in tests

- **Symptom:** a test fails with graphql's "another module or realm" error, though the schema is fine.
- **Cause:** under Vitest's SSR loader an externalized dependency gets graphql's CommonJS build while inlined
  source gets the ESM one, so two copies of `graphql` meet one schema.
- **Avoid it by:** adding any new dependency that imports `graphql` to `server.deps.inline` in the package's
  `vitest.config.ts`, beside the ones already there.
- **Where:** `packages/graphql-casl/vitest.config.ts`, `packages/graphql-casl-codegen/vitest.config.ts`

## A regenerated site lockfile installs here and fails in the Pages workflow

- **Symptom:** `npm ci` in `site/` passes locally, then fails in `.github/workflows/pages.yml` with
  `EBADPLATFORM` for `fsevents`, or `ECONNREFUSED` for a registry the runner can't reach.
- **Cause:** npm writes the configured registry's host into every `resolved` URL, and npm 11 has written
  `fsevents` as `extraneous` instead of `optional`, which the workflow's older npm refuses on Linux. No pull
  request check installs `site/`.
- **Avoid it by:** regenerating the lockfile with the workflow's Node version and
  `--registry=https://registry.npmjs.org`, then checking that every `resolved` URL is on that host and nothing
  is `extraneous`.
- **Where:** `site/package-lock.json`, `.github/workflows/pages.yml`
