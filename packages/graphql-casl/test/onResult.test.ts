import { makeExecutableSchema } from '@graphql-tools/schema';
import { type ExecutionResult, graphql, parse, subscribe } from 'graphql';
import { describe, expect, it, vi } from 'vitest';
import {
  Actions,
  applyPermissions,
  createCan,
  createGraphQLAbility,
  createTyped,
  type PermissionsMap,
} from '../src/index.js';

type Note = { id: string; locked: boolean };
type AppSubjectMap = { Note: Note };

const OPEN: Note = { id: 'open', locked: false };
const ALSO_OPEN: Note = { id: 'also-open', locked: false };
const LOCKED: Note = { id: 'locked', locked: true };

const canUser = createCan<object, AppSubjectMap>(
  async () => {
    const { can, cannot, build } = createGraphQLAbility<AppSubjectMap>();
    can(Actions.read, 'Note');
    cannot(Actions.read, 'Note', { locked: true });
    return build();
  },
  () => true,
  createTyped<AppSubjectMap>(),
);

const readNote = canUser.onResult(Actions.read, 'Note');
const permissions: PermissionsMap = {
  Query: { notes: readNote, groups: readNote },
  Subscription: { noteChanged: readNote },
};

const typeDefs = /* GraphQL */ `
  type Note {
    id: ID!
  }
  type Query {
    notes: [Note]
    groups: [[Note]]
  }
  type Subscription {
    noteChanged: Note
  }
`;

/** Queries `notes`, guarded by `onResult`, with a resolver that returns `value`. */
async function queryNotes(value: () => unknown): Promise<ExecutionResult> {
  const schema = makeExecutableSchema({ typeDefs, resolvers: { Query: { notes: value } } });
  return graphql({ schema: applyPermissions(schema, permissions), source: '{ notes { id } }', contextValue: {} });
}

/** Yields the notes one at a time; the generator can be read only once. */
function* generate(notes: readonly Note[]): Generator<Note> {
  yield* notes;
}

/** A promise that is itself a function, which GraphQL awaits like any other. */
function callablePromise<T>(value: T): PromiseLike<T> {
  const settled = Promise.resolve(value);
  // biome-ignore lint/suspicious/noThenProperty: the value under test is a callable thenable
  return Object.assign(() => undefined, { then: settled.then.bind(settled) }) as PromiseLike<T>;
}

/** The ways a resolver may hand GraphQL a list. */
const SHAPES = [
  { shape: 'an array', listOf: (notes: readonly Note[]): unknown => [...notes] },
  { shape: 'an array of promises', listOf: (notes: readonly Note[]) => notes.map(async (note) => note) },
  { shape: 'an array of callable promises', listOf: (notes: readonly Note[]) => notes.map(callablePromise) },
  { shape: 'a Set', listOf: (notes: readonly Note[]) => new Set(notes) },
  { shape: 'a generator', listOf: (notes: readonly Note[]) => generate(notes) },
];

describe('onResult — the shapes a list may take', () => {
  it.each(SHAPES)('denies $shape holding a forbidden row', async ({ listOf }) => {
    const result = await queryNotes(() => listOf([OPEN, LOCKED]));

    expect(result.data?.notes).toBeNull();
    expect(result.errors?.[0]?.message).toBe('Forbidden');
  });

  it.each(SHAPES)('returns $shape of permitted rows', async ({ listOf }) => {
    const result = await queryNotes(() => listOf([OPEN, ALSO_OPEN]));

    expect(result.errors).toBeUndefined();
    expect(result.data?.notes).toEqual([{ id: 'open' }, { id: 'also-open' }]);
  });

  it('checks the rows of a nested list', async () => {
    const schema = makeExecutableSchema({ typeDefs, resolvers: { Query: { groups: () => [[OPEN], [LOCKED]] } } });

    const result = await graphql({
      schema: applyPermissions(schema, permissions),
      source: '{ groups { id } }',
      contextValue: {},
    });

    expect(result.data?.groups).toBeNull();
    expect(result.errors?.[0]?.message).toBe('Forbidden');
  });

  it('leaves an element that failed to load to GraphQL', async () => {
    const result = await queryNotes(() => [OPEN, Promise.reject(new Error('row is gone'))]);

    expect(result.data?.notes).toEqual([{ id: 'open' }, null]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors?.[0]?.message).toBe('row is gone');
    expect(result.errors?.[0]?.path).toEqual(['notes', 1]);
  });

  it('never reloads an element whose first load failed', async () => {
    // A lazy query runs again on every `then`, so a second one could return a row nothing checked.
    let loads = 0;
    const lazyRow: PromiseLike<Note> = {
      // biome-ignore lint/suspicious/noThenProperty: a query builder is a thenable
      then: (onRow, onError) => {
        loads++;
        return (loads === 1 ? Promise.reject(new Error('timeout')) : Promise.resolve(LOCKED)).then(onRow, onError);
      },
    };

    const result = await queryNotes(() => [lazyRow]);

    expect(result.data?.notes).toEqual([null]);
    expect(loads).toBe(1);
  });
});

describe('onResult — a subscription stream', () => {
  it.each([
    { kind: 'an object', base: {} },
    { kind: 'a function', base: () => undefined },
  ])('refuses the raw stream and closes it when it is $kind', async ({ base }) => {
    const close = vi.fn(async () => ({ done: true as const, value: undefined }));
    const stream: AsyncIterableIterator<unknown> = Object.assign(base, {
      [Symbol.asyncIterator]: () => stream,
      next: async () => ({ done: false, value: { noteChanged: LOCKED } }),
      return: close,
    });
    const schema = makeExecutableSchema({
      typeDefs,
      resolvers: { Subscription: { noteChanged: { subscribe: () => stream } } },
    });

    const result = await subscribe({
      schema: applyPermissions(schema, permissions),
      document: parse('subscription { noteChanged { id } }'),
      contextValue: {},
    });

    expect((result as ExecutionResult).errors?.[0]?.message).toMatch(/Subscription\.noteChanged.*stream/);
    expect(close).toHaveBeenCalledOnce();
  });
});
