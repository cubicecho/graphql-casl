/** Subject helpers: a subject-name namespace and a `typed()` tagger, bound to one {@link SubjectMap}. */

/**
 * A subject-name namespace: every key of `TMap` mapped to its own name as a
 * string literal. `Subject.User` has type `'User'`, not `string`.
 *
 * @typeParam TMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 */
export type Subjects<TMap> = { readonly [K in string & keyof TMap]: K };

/**
 * Returns a {@link Subjects} namespace for `TMap`: autocompleted, typo-proof subject names.
 *
 * @typeParam TMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @returns A namespace mapping each subject name to itself.
 *
 * @remarks
 * Every API that takes a subject name also accepts the bare string literal and checks it as strictly. The
 * object is a `Proxy` that answers every property with its own name, so it cannot be enumerated, spread or
 * serialized.
 *
 * @example
 * ```ts
 * const Subject = subjectsOf<AppSubjectMap>();
 *
 * ability.can('read', Subject.User); // typed literal 'User', not plain string
 * Subject.Uesr;                      // compile error: no such property
 * ```
 */
export function subjectsOf<TMap extends Record<string, object>>(): Subjects<TMap> {
  return new Proxy(Object.create(null), {
    // Every string key answers with itself; the type parameter restricts which are reachable.
    get: (_target, property) => (typeof property === 'symbol' ? undefined : property),
  }) as Subjects<TMap>;
}

/**
 * Returns a helper that checks a subject-name const object against the keys of `TMap`.
 *
 * @typeParam TMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @returns A function that returns the object it is given.
 * @deprecated Use {@link subjectsOf}, which needs no object to keep in step with the schema.
 *
 * @remarks
 * The object's keys must cover the derived type names exactly, interfaces and unions included. It is not
 * scheduled for removal.
 *
 * @example
 * ```ts
 * const Subject = createSubjects<AppSubjectMap>()({
 *   User: 'User', Note: 'Note', Org: 'Org', OrgMember: 'OrgMember',
 * } as const);
 *
 * ability.can('read', Subject.User); // typed literal 'User', not plain string
 * ```
 */
export function createSubjects<TMap extends Record<string, object>>() {
  return function subjects<T extends Record<string & keyof TMap, string & keyof TMap>>(map: T): T {
    return map;
  };
}

/**
 * Returns a `typed(type, attrs)` helper bound to a specific subject map.
 *
 * @typeParam TMap - The subject map, e.g. `SubjectMap<Resolvers, ResolversTypes>`.
 * @returns The `typed` helper.
 *
 * @remarks
 * It tags a plain object with the `__typename` CASL classifies it by, at runtime and in the types. Call it
 * once at the app level.
 *
 * @example
 * ```ts
 * const typed = createTyped<AppSubjectMap>();
 * ability.can('update', typed('User', { id: targetId }));
 * ```
 */
export function createTyped<TMap extends Record<string, object>>() {
  return function typed<K extends string & keyof TMap>(type: K, attrs: Partial<TMap[K]>): TMap[K] & { __typename: K } {
    // The tag comes last, so an `attrs` with its own `__typename` cannot mis-tag the subject.
    return { ...attrs, __typename: type } as unknown as TMap[K] & { __typename: K };
  };
}
