/**
 * Reads what a resolver returned the way GraphQL will, so a rule on the resolved
 * value checks every record the response can hold.
 */

import { type GraphQLOutputType, type GraphQLResolveInfo, getNullableType, isListType } from 'graphql';
import { isWeakKey } from './internal.js';
import { isThenable } from './rules.js';

/**
 * Whether a value is something GraphQL reads as a list.
 *
 * @param value - The value to test.
 * @returns `true` for an iterable object; `false` for a string or a function.
 */
function isIterableObject(value: unknown): value is Iterable<unknown> {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, Symbol.iterator) === 'function';
}

/**
 * Whether a value is a stream, such as what a subscription's `subscribe` returns.
 *
 * @param value - The value to test.
 * @returns `true` for an async iterable, which may be an object or a function.
 */
function isStream(value: unknown): value is AsyncIterable<unknown> {
  return isWeakKey(value) && typeof Reflect.get(value, Symbol.asyncIterator) === 'function';
}

/**
 * Ends a stream nobody will read, so its source releases what it holds.
 *
 * @param stream - The stream to close.
 */
async function closeStream(stream: AsyncIterable<unknown>): Promise<void> {
  await stream[Symbol.asyncIterator]().return?.();
}

/**
 * Whether a list element can be used as it is, with nothing to await or read.
 *
 * @param item - The element.
 * @returns `false` for a promise, a list or a stream.
 */
function isSettled(item: unknown): boolean {
  return !isThenable(item) && !isIterableObject(item) && !isStream(item);
}

/**
 * The items of a list, reading an iterable once.
 *
 * @param value - The resolved value.
 * @param isListField - Whether the schema declares a list here.
 * @returns The items, or `undefined` when GraphQL would not read the value as a list.
 */
function itemsOf(value: unknown, isListField: boolean): readonly unknown[] | undefined {
  if (Array.isArray(value)) {
    return value;
  }
  const isIterableList = isListField && isIterableObject(value);
  return isIterableList ? [...value] : undefined;
}

/**
 * A promise that is already rejected and will not be reported as unhandled.
 *
 * @param reason - What it rejects with.
 * @returns The promise.
 */
function rejected(reason: unknown): Promise<never> {
  const failure = Promise.reject(reason);
  failure.catch(() => undefined);
  return failure;
}

/**
 * Settles every list in a resolved value into an array of records.
 *
 * @param value - What the field resolved to.
 * @param type - The type the schema declares for it.
 * @param info - The field's resolve info, to name the field.
 * @returns The value to check and to return. An array with nothing to settle is returned as is.
 * @throws If the value is a stream, which holds no record yet.
 *
 * @remarks
 * An element that failed to load stays a rejected promise, so GraphQL reports it at its own path.
 */
export async function settledResult(
  value: unknown,
  type: GraphQLOutputType,
  info: GraphQLResolveInfo,
): Promise<unknown> {
  if (isStream(value)) {
    closeStream(value).catch(() => undefined);
    throw new Error(
      `graphql-casl: \`onResult\` cannot check \`${info.parentType.name}.${info.fieldName}\`, which resolved to a ` +
        'stream: its events do not exist yet. Give the subscription field a `resolve`, so the rule runs on each ' +
        'event, or put the rule on the fields of the type it returns.',
    );
  }

  const declared = getNullableType(type);
  const isListField = isListType(declared);
  const items = itemsOf(value, isListField);
  if (!items) {
    return value;
  }
  if (items.every(isSettled)) {
    return items;
  }

  const itemType = isListField ? declared.ofType : type;
  const outcomes = await Promise.allSettled(items.map(async (item) => settledResult(await item, itemType, info)));
  return outcomes.map((outcome) => (outcome.status === 'fulfilled' ? outcome.value : rejected(outcome.reason)));
}

/**
 * The records in a settled result.
 *
 * @param settled - What {@link settledResult} returned.
 * @returns Every record, nested lists included; none for `null` or an element that failed to load.
 */
export function recordsIn(settled: unknown): unknown[] {
  if (Array.isArray(settled)) {
    return settled.flatMap((item) => recordsIn(item));
  }
  const holdsNoRecord = settled === null || settled === undefined || isThenable(settled);
  return holdsNoRecord ? [] : [settled];
}
