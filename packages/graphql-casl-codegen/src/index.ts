/**
 * A GraphQL Code Generator plugin that emits the `@vantreeseba/graphql-casl` subject bindings for your
 * generated resolver types.
 *
 * @remarks
 * Run it after `typescript` and `typescript-resolvers` in the same output file, since it references the
 * types they emit. It generates:
 *
 * - `AppSubjectMap`: `SubjectMap<Resolvers, ResolversTypes>`
 * - `Subject`: a `subjectsOf` namespace of subject names, derived from the map
 * - `typed`: a `createTyped` tagger bound to `AppSubjectMap`
 * - `ability`: a `createGraphQLAbility` factory bound to `AppSubjectMap`
 *
 * @packageDocumentation
 */

import type { PluginFunction, PluginValidateFn } from '@graphql-codegen/plugin-helpers';

/** Configuration for the {@link plugin}. Every option can be left out. */
export interface GraphqlCaslPluginConfig {
  /**
   * Import path for the runtime library.
   *
   * @defaultValue `'@vantreeseba/graphql-casl'`
   */
  importPath?: string;
  /**
   * Name of the generated subject-map type.
   *
   * @defaultValue `'AppSubjectMap'`
   */
  subjectMapTypeName?: string;
  /**
   * Name of the generated subject-name namespace.
   *
   * @defaultValue `'Subject'`
   */
  subjectConstName?: string;
  /**
   * Name of the generated `typed` tagger.
   *
   * @defaultValue `'typed'`
   */
  typedName?: string;
  /**
   * Name of the generated ability factory.
   *
   * @defaultValue `'ability'`
   */
  abilityName?: string;
  /**
   * Name of the `Resolvers` type emitted by `typescript-resolvers`.
   *
   * @defaultValue `'Resolvers'`
   */
  resolversTypeName?: string;
  /**
   * Name of the `ResolversTypes` type emitted by `typescript-resolvers`.
   *
   * @defaultValue `'ResolversTypes'`
   */
  resolversTypesName?: string;
}

const DEFAULTS = {
  importPath: '@vantreeseba/graphql-casl',
  subjectMapTypeName: 'AppSubjectMap',
  subjectConstName: 'Subject',
  typedName: 'typed',
  abilityName: 'ability',
  resolversTypeName: 'Resolvers',
  resolversTypesName: 'ResolversTypes',
} satisfies Required<GraphqlCaslPluginConfig>;

/** The option names this plugin owns. Every other key in the config is not ours. */
const OPTION_NAMES = Object.keys(DEFAULTS) as (keyof GraphqlCaslPluginConfig)[];

/**
 * Fills in the default of every option the config leaves out or sets to `undefined`.
 *
 * @param config - The config as passed; the CLI may pass none.
 * @returns A value for each option.
 */
function resolvedOptions(config: GraphqlCaslPluginConfig | undefined): Required<GraphqlCaslPluginConfig> {
  const options: Required<GraphqlCaslPluginConfig> = { ...DEFAULTS };
  for (const name of OPTION_NAMES) {
    options[name] = config?.[name] ?? DEFAULTS[name];
  }
  return options;
}

/**
 * The codegen plugin: emits the subject map type and the helpers typed to it.
 *
 * @param _schema - Unused; the output depends only on the config.
 * @param _documents - Unused.
 * @param config - The names to emit and the types to reference.
 * @returns The generated source and the import it needs.
 */
export const plugin: PluginFunction<GraphqlCaslPluginConfig> = (_schema, _documents, config) => {
  const opts = resolvedOptions(config);

  const content = [
    `export type ${opts.subjectMapTypeName} = SubjectMap<${opts.resolversTypeName}, ${opts.resolversTypesName}>;`,
    '',
    `export const ${opts.subjectConstName} = subjectsOf<${opts.subjectMapTypeName}>();`,
    '',
    `export const ${opts.typedName} = createTyped<${opts.subjectMapTypeName}>();`,
    '',
    `export const ${opts.abilityName} = () => createGraphQLAbility<${opts.subjectMapTypeName}>();`,
    '',
  ].join('\n');

  return {
    prepend: [`import { createGraphQLAbility, createTyped, type SubjectMap, subjectsOf } from '${opts.importPath}';`],
    content,
  };
};

/**
 * Checks the options this plugin reads, and only those.
 *
 * @param _schema - Unused.
 * @param _documents - Unused.
 * @param config - The config of the whole output.
 * @throws If one of this plugin's options is not a string.
 *
 * @remarks
 * The config also holds the keys the CLI injects and the options of every other plugin in the output, so
 * unknown keys are not errors.
 */
export const validate: PluginValidateFn = async (_schema, _documents, config) => {
  for (const key of OPTION_NAMES) {
    const value = (config as GraphqlCaslPluginConfig | undefined)?.[key];
    if (value !== undefined && typeof value !== 'string') {
      throw new Error(`graphql-casl-codegen: config option \`${key}\` must be a string.`);
    }
  }
};
