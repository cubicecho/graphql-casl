/**
 * Argument validation as a rule: {@link validateArgs} runs a
 * [Standard Schema](https://standardschema.dev) over a field's arguments before the resolver.
 *
 * @remarks
 * Zod (3.24+), valibot, arktype and yup (1.7+) schemas all expose the `~standard` property the spec
 * defines, so none of them is a dependency. The interface is vendored below, as the spec intends.
 */

import type { GraphQLResolveInfo } from 'graphql';
import { GraphQLError } from 'graphql';
import { denialOf, isThenable, type Rule } from './rules.js';

// ---------------------------------------------------------------------------
// The Standard Schema interface, copied verbatim from
// https://github.com/standard-schema/standard-schema (MIT). The spec is
// designed to be vendored rather than depended on, so that a library can
// accept any conforming validator without adding a package.
// ---------------------------------------------------------------------------

/** The Standard Schema interface. */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  /** The Standard Schema properties. */
  readonly '~standard': StandardSchemaV1.Props<Input, Output>;
}

// biome-ignore lint/style/noNamespace: vendored verbatim; an ambient namespace holds only types and is erased.
export declare namespace StandardSchemaV1 {
  /** The Standard Schema properties interface. */
  export interface Props<Input = unknown, Output = Input> {
    /** The version number of the standard. */
    readonly version: 1;
    /** The vendor name of the schema library. */
    readonly vendor: string;
    /** Validates unknown input values. */
    readonly validate: (value: unknown) => Result<Output> | Promise<Result<Output>>;
    /** Inferred types associated with the schema. */
    readonly types?: Types<Input, Output> | undefined;
  }

  /** The result interface of the validate function. */
  export type Result<Output> = SuccessResult<Output> | FailureResult;

  /** The result interface if validation succeeds. */
  export interface SuccessResult<Output> {
    /** The typed output value. */
    readonly value: Output;
    /** The non-existent issues. */
    readonly issues?: undefined;
  }

  /** The result interface if validation fails. */
  export interface FailureResult {
    /** The issues of failed validation. */
    readonly issues: ReadonlyArray<Issue>;
  }

  /** The issue interface of the failure output. */
  export interface Issue {
    /** The error message of the issue. */
    readonly message: string;
    /** The path of the issue, if any. */
    readonly path?: ReadonlyArray<PropertyKey | PathSegment> | undefined;
  }

  /** The path segment interface of the issue. */
  export interface PathSegment {
    /** The key representing a path segment. */
    readonly key: PropertyKey;
  }

  /** The Standard Schema types interface. */
  export interface Types<Input = unknown, Output = Input> {
    /** The input type of the schema. */
    readonly input: Input;
    /** The output type of the schema. */
    readonly output: Output;
  }

  /** Infers the input type of a Standard Schema. */
  export type InferInput<Schema extends StandardSchemaV1> = NonNullable<Schema['~standard']['types']>['input'];

  /** Infers the output type of a Standard Schema. */
  export type InferOutput<Schema extends StandardSchemaV1> = NonNullable<Schema['~standard']['types']>['output'];
}

// ---------------------------------------------------------------------------
// End of the vendored spec.
// ---------------------------------------------------------------------------

/** The `extensions.code` a {@link validateArgs} failure carries, which is Apollo's code for malformed input. */
export const BAD_USER_INPUT = 'BAD_USER_INPUT';

/** One validation problem, as listed under `extensions.issues` of the error {@link validateArgs} throws. */
export interface ArgumentIssue {
  /** The validator's message for this problem. */
  readonly message: string;
  /**
   * Where in the arguments it was found, outermost key first: `['input', 'tags', 0]`. Empty for a
   * problem with the arguments as a whole.
   */
  readonly path: ReadonlyArray<string | number>;
}

/**
 * The arguments type a resolver behind `validateArgs(schema)` receives: the schema's *output* type.
 *
 * @typeParam TSchema - The Standard Schema.
 *
 * @example
 * ```ts
 * const CreateNoteArgs = z.object({ input: z.object({ title: z.string().trim().min(1) }) });
 * type Args = ValidatedArgs<typeof CreateNoteArgs>; // { input: { title: string } }
 * ```
 */
export type ValidatedArgs<TSchema extends StandardSchemaV1> = StandardSchemaV1.InferOutput<TSchema>;

/** Options for {@link validateArgs}. */
export interface ValidateArgsOptions {
  /**
   * Whether the resolver receives the schema's parsed output in place of the raw arguments.
   *
   * @defaultValue `true`
   *
   * @remarks
   * `false` validates only: the resolver sees the arguments GraphQL coerced, and the output is discarded.
   */
  replace?: boolean;
}

/**
 * A rule that validates a field's arguments, and on success calls the resolver with the parsed output as
 * its `args`.
 *
 * @typeParam TSchema - The Standard Schema; {@link ValidatedArgs} names its output type.
 * @param schema - Any object with a `~standard` property, such as a zod, valibot, arktype or yup schema.
 * @param [options] - The {@link ValidateArgsOptions}.
 * @returns A rule; not checkable.
 * @throws If `schema` is not a Standard Schema.
 *
 * @remarks
 * A failure rejects with a `GraphQLError` that lists the issues under {@link BAD_USER_INPUT}. It is not a
 * permission denial, so `fallbackError` never rewords it. Compose the rule with `wrap`, the authorization
 * rule first, since the combinators reject it.
 *
 * @example
 * ```ts
 * const CreateNoteArgs = z.object({
 *   input: z.object({ title: z.string().trim().min(1, 'A note needs a title') }),
 * });
 *
 * const permissions = {
 *   Mutation: {
 *     createNote: wrap(canUser(Actions.create, Subject.Note), validateArgs(CreateNoteArgs)),
 *   },
 * } satisfies PermissionsMap<Resolvers>;
 * ```
 */
export function validateArgs<TSchema extends StandardSchemaV1>(schema: TSchema, options?: ValidateArgsOptions): Rule {
  const standard = (schema as Partial<StandardSchemaV1> | null | undefined)?.['~standard'];
  if (typeof standard?.validate !== 'function') {
    throw new Error(
      'graphql-casl: `validateArgs` expects a Standard Schema — an object with a `~standard` ' +
        'property, which zod (3.24+), valibot, arktype and yup (1.7+) schemas all have. ' +
        'See https://standardschema.dev.',
    );
  }
  const validate = standard.validate;
  const replace = options?.replace ?? true;

  /** Delivers the validator's answer: rejects on issues, else runs the resolver. */
  function settle(
    result: StandardSchemaV1.Result<unknown>,
    resolve: Parameters<Rule>[0],
    parent: unknown,
    args: unknown,
    context: unknown,
    info: GraphQLResolveInfo,
  ): unknown {
    if (result.issues) {
      return Promise.reject(invalidArguments(result.issues));
    }
    return resolve(parent, replace ? result.value : args, context, info);
  }

  return (resolve, parent, args, context, info) => {
    let result: StandardSchemaV1.Result<unknown> | Promise<StandardSchemaV1.Result<unknown>>;
    try {
      result = validate(args);
    } catch (error) {
      // A validator that broke is a rule failure, which error control tells apart from a decision.
      return Promise.reject(error);
    }
    if (isThenable(result)) {
      return Promise.resolve(result).then((settled) => settle(settled, resolve, parent, args, context, info));
    }
    // Synchronous when the validator and the resolver both are, as `Rule` allows.
    return settle(result, resolve, parent, args, context, info) as Promise<unknown>;
  };
}

/**
 * Builds the error a failed validation rejects with.
 *
 * @param issues - The validator's issues.
 * @returns A `GraphQLError` with the `BAD_USER_INPUT` code.
 *
 * @remarks
 * It is marked as an explicit denial, so error control passes it through untouched.
 */
function invalidArguments(issues: ReadonlyArray<StandardSchemaV1.Issue>): Error {
  const flattened: ArgumentIssue[] = issues.map((issue) => ({
    message: issue.message,
    path: pathOf(issue),
  }));
  const message = flattened
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
  const error = new GraphQLError(message, {
    extensions: { code: BAD_USER_INPUT, issues: flattened },
  });
  return denialOf(error);
}

/**
 * Flattens an issue's path to its keys.
 *
 * @param issue - One validator issue.
 * @returns The keys, outermost first; empty when the issue has no path.
 *
 * @remarks
 * The spec allows a bare key or a `{ key }` object per segment. A symbol key has no JSON form, so it is
 * spelled out.
 */
function pathOf(issue: StandardSchemaV1.Issue): ReadonlyArray<string | number> {
  if (!issue.path) {
    return [];
  }
  return issue.path.map((segment) => {
    const key = typeof segment === 'object' && segment !== null ? segment.key : segment;
    return typeof key === 'symbol' ? String(key) : key;
  });
}
