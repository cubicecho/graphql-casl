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
