/**
 * Field rules that read `parent` on a schema built with `@graphql-tools/stitch`,
 * against every major from 9 to 12 (devDependency aliases `stitch-v9` … `stitch-v12`).
 *
 * The subschema projects: it returns only the fields it was asked for, as a
 * stitched subschema's caller does. So a rule sees `ownerId` only if something
 * added it to the request. The documented setup ("Stitched schemas" in
 * docs/guides/field-level-rules.md) is to guard the subschema and give the
 * gateway a `selectionSet` hint. The last block pins the version-dependent
 * gateway behaviour that guide warns about. If it starts failing, stitch has
 * changed and the guide needs updating.
 */

import { makeExecutableSchema } from '@graphql-tools/schema';
import { type GraphQLSchema, graphql } from 'graphql';
import { stitchSchemas as stitch9 } from 'stitch-v9';
import { stitchSchemas as stitch10 } from 'stitch-v10';
import { stitchSchemas as stitch11 } from 'stitch-v11';
import { stitchSchemas as stitch12 } from 'stitch-v12';
import { describe, expect, it } from 'vitest';
import { applyPermissions, type Rule, rule } from '../../src/index.js';

/** The slice of `stitchSchemas` these tests use; each major's own config type differs. */
type StitchSchemas = (config: { subschemas: unknown[]; resolvers?: unknown }) => GraphQLSchema;

const VERSIONS: ReadonlyArray<{ major: number; stitchSchemas: StitchSchemas }> = [
  { major: 9, stitchSchemas: stitch9 as unknown as StitchSchemas },
  { major: 10, stitchSchemas: stitch10 as unknown as StitchSchemas },
  { major: 11, stitchSchemas: stitch11 as unknown as StitchSchemas },
  { major: 12, stitchSchemas: stitch12 as unknown as StitchSchemas },
];

interface Context {
  userId: string;
}

const ITEM = { id: '1', name: 'first', ownerId: 'alice' };
const QUERY = '{ items { name } }';
const OWNER_HINT = { Item: { name: { selectionSet: '{ ownerId }', resolve: (item: { name: string }) => item.name } } };

/** Field names requested of `Query.items`, so the subschema projects like a real one. */
function requested(info: { fieldNodes: ReadonlyArray<{ selectionSet?: { selections: readonly unknown[] } }> }) {
  return (info.fieldNodes[0]?.selectionSet?.selections ?? []).flatMap((selection) =>
    (selection as { kind: string }).kind === 'Field' ? [(selection as { name: { value: string } }).name.value] : [],
  );
}

/** A fresh subschema each time: `inPlace` guards mutate the one they are given. */
function itemsSchema(typeDefs = 'type Item { id: ID! name: String ownerId: ID! } type Query { items: [Item!]! }') {
  return makeExecutableSchema({
    typeDefs,
    resolvers: {
      Query: {
        items: (_parent: unknown, _args: unknown, _context: unknown, info: Parameters<typeof requested>[0]) => [
          Object.fromEntries(requested(info).map((key) => [key, ITEM[key as keyof typeof ITEM]])),
        ],
      },
    },
  });
}

/** `Item.name` is readable by its owner only; `seen` records the `ownerId` each call saw. */
function ownerRule() {
  const seen: unknown[] = [];
  const isOwner: Rule = rule((parent, _args, context) => {
    const { ownerId } = parent as { ownerId?: string };
    seen.push(ownerId);
    return ownerId === (context as Context).userId;
  });
  return { isOwner, seen };
}

async function readName(schema: GraphQLSchema, userId: string) {
  const result = await graphql({ schema, source: QUERY, contextValue: { userId } satisfies Context });
  return {
    name: (result.data as { items?: Array<{ name: string | null }> } | null)?.items?.[0]?.name ?? null,
    errors: result.errors?.map((error) => error.message) ?? [],
  };
}

describe.each(VERSIONS)('@graphql-tools/stitch $major', ({ major, stitchSchemas }) => {
  describe.each([false, true])('subschema guarded (inPlace: %s), hint at the gateway', (inPlace) => {
    it('lets the owner read the field, running the rule once with the hinted field', async () => {
      const { isOwner, seen } = ownerRule();
      const gateway = stitchSchemas({
        subschemas: [{ schema: applyPermissions(itemsSchema(), { Item: { name: isOwner } }, { inPlace }) }],
        resolvers: OWNER_HINT,
      });

      expect(await readName(gateway, 'alice')).toEqual({ name: 'first', errors: [] });
      expect(seen).toEqual(['alice']);
    });

    it('still denies everyone else', async () => {
      const { isOwner } = ownerRule();
      const gateway = stitchSchemas({
        subschemas: [{ schema: applyPermissions(itemsSchema(), { Item: { name: isOwner } }, { inPlace }) }],
        resolvers: OWNER_HINT,
      });

      expect(await readName(gateway, 'bob')).toEqual({ name: null, errors: ['Forbidden'] });
    });

    it('denies the owner too without the hint, because the rule never sees ownerId', async () => {
      const { isOwner, seen } = ownerRule();
      const gateway = stitchSchemas({
        subschemas: [{ schema: applyPermissions(itemsSchema(), { Item: { name: isOwner } }, { inPlace }) }],
      });

      expect(await readName(gateway, 'alice')).toEqual({ name: null, errors: ['Forbidden'] });
      expect(seen).toEqual([undefined]);
    });
  });

  // Pinned, not endorsed: the guide tells readers not to rely on these.
  describe('rule on the gateway (version-dependent)', () => {
    const honoursHints = major < 12;

    it(`${honoursHints ? 'sees' : 'loses'} a resolver selectionSet hint`, async () => {
      const { isOwner, seen } = ownerRule();
      const gateway = applyPermissions(
        stitchSchemas({ subschemas: [{ schema: itemsSchema() }], resolvers: OWNER_HINT }),
        { Item: { name: isOwner } },
      );

      const read = await readName(gateway, 'alice');
      if (honoursHints) {
        expect(read).toEqual({ name: 'first', errors: [] });
        expect(seen).toEqual(['alice']);
      } else {
        // The backbone executor runs the hinted resolver with the full parent,
        // then graphql-js runs it again with the parent narrowed to the query.
        expect(read).toEqual({ name: null, errors: ['Forbidden'] });
        expect(seen).toEqual(['alice', undefined]);
      }
    });

    it(`${honoursHints ? 'sees' : 'loses'} a merged type's field selectionSet hint`, async () => {
      const { isOwner } = ownerRule();
      const names = makeExecutableSchema({
        typeDefs: 'type Item { id: ID! name: String } type Query { itemsByIds(ids: [ID!]!): [Item]! }',
        resolvers: {
          Query: {
            itemsByIds: (_parent: unknown, { ids }: { ids: string[] }) => ids.map((id) => ({ id, name: ITEM.name })),
          },
        },
      });
      const gateway = applyPermissions(
        stitchSchemas({
          subschemas: [
            {
              schema: itemsSchema('type Item { id: ID! ownerId: ID! } type Query { items: [Item!]! }'),
              merge: { Item: { selectionSet: '{ id }', fieldName: 'items', resolve: () => null } },
            },
            {
              schema: names,
              merge: {
                Item: {
                  selectionSet: '{ id }',
                  fieldName: 'itemsByIds',
                  key: ({ id }: { id: string }) => id,
                  argsFromKeys: (ids: readonly string[]) => ({ ids }),
                  fields: { name: { selectionSet: '{ ownerId }' } },
                },
              },
            },
          ],
        }),
        { Item: { name: isOwner } },
      );

      expect(await readName(gateway, 'alice')).toEqual(
        honoursHints ? { name: 'first', errors: [] } : { name: null, errors: ['Forbidden'] },
      );
    });
  });
});
