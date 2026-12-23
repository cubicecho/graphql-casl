## [1.12.1](https://github.com/cubicecho/graphql-casl/compare/v1.12.0...v1.12.1) (2026-12-23)


### Bug Fixes

* await a promise that is itself a function ([fef1871](https://github.com/cubicecho/graphql-casl/commit/fef1871fe298f8aaad349929e6a2da8779c54793))
* check every record onResult returns, whatever holds the list ([6bac6e6](https://github.com/cubicecho/graphql-casl/commit/6bac6e6bc8d0018ec8e0f6b83a3bcca2f2efedce))
* **codegen:** keep the default of an option set to undefined ([5c2fdb1](https://github.com/cubicecho/graphql-casl/commit/5c2fdb16b98aa46673489418554369831b7977d0))
* **codegen:** require a runtime that exports subjectsOf ([28109d9](https://github.com/cubicecho/graphql-casl/commit/28109d9e6000b55edf839cb27c9ad2cf2241e205))
* deny when isAuthenticated or the ability answers undefined ([e2ec70d](https://github.com/cubicecho/graphql-casl/commit/e2ec70d5fbee7e817c94d8e6d1c0bb267c36748d))
* give a bare resolve() the arguments of the current call ([2b06170](https://github.com/cubicecho/graphql-casl/commit/2b0617027b2892d4a4e1a3f2f3e552631ef7bb3a))
* give the reason of the rule that denied the field ([882d91e](https://github.com/cubicecho/graphql-casl/commit/882d91e1cc71c8990fc01c22d681eeb0021a3a10))
* never share a cached verdict between arguments JSON cannot tell apart ([16dbf3d](https://github.com/cubicecho/graphql-casl/commit/16dbf3dc0175e3b98e001010bbcc6828ade6b9b8))
* read only the permissions map's own entries ([098fc79](https://github.com/cubicecho/graphql-casl/commit/098fc791362fb9a9820588829e6a2aee67f4600a))
* report filtered denials on each subscription event under envelop ([6385400](https://github.com/cubicecho/graphql-casl/commit/6385400a2d15dd83c2521d4c9dd31615f0e04828))
* scope a rule with empty conditions, and any class-based adapter ([1a91c0d](https://github.com/cubicecho/graphql-casl/commit/1a91c0d9089f66384a6054d93038c785b310cda1))

# [1.12.0](https://github.com/cubicecho/graphql-casl/compare/v1.11.0...v1.12.0) (2026-11-30)


### Features

* ship agent docs in the packages ([c28fd9a](https://github.com/cubicecho/graphql-casl/commit/c28fd9ad80cfa407606de870f6964f609e41d4fa))

# [1.11.0](https://github.com/cubicecho/graphql-casl/compare/v1.10.0...v1.11.0) (2026-10-14)


### Features

* export named constants for the mode options ([a2063c0](https://github.com/cubicecho/graphql-casl/commit/a2063c08c802b9092afa23a43f7a0e53ca9b04ce))
* export WILDCARD and isAction from the runtime ([f026a1c](https://github.com/cubicecho/graphql-casl/commit/f026a1cefa8a28ad9e4d2c28b5c6997a8b9e71eb))
* let validateGraphQLRules check operators against a leaf adapter ([34fbd4c](https://github.com/cubicecho/graphql-casl/commit/34fbd4cd9e95f8a6a75647b80730ab666413e252))

# [1.10.0](https://github.com/cubicecho/graphql-casl/compare/v1.9.0...v1.10.0) (2026-09-04)


### Features

* **directives:** add [@can](https://github.com/can) / [@rule](https://github.com/rule) SDL directives package ([64bb050](https://github.com/cubicecho/graphql-casl/commit/64bb050a79c4e89a32aebafd93b55c16f82c20e8))

# [1.9.0](https://github.com/cubicecho/graphql-casl/compare/v1.8.0...v1.9.0) (2026-09-04)


### Features

* add granted scopes, a parent field's decision reused by its children ([cb27495](https://github.com/cubicecho/graphql-casl/commit/cb2749509f40422e09196924ad947fd3f30a14d8))
* add strict and disabled options, and an /apollo reporting plugin ([0a57637](https://github.com/cubicecho/graphql-casl/commit/0a576373644e9aab90d65cae322d3fa00cb6a384))

# [1.8.0](https://github.com/cubicecho/graphql-casl/compare/v1.7.0...v1.8.0) (2026-09-04)


### Features

* inherit permissions map rules from interfaces and unions ([1ced308](https://github.com/cubicecho/graphql-casl/commit/1ced3080a3b8ea7077a8a67436739a7ad7679e4e))

# [1.7.0](https://github.com/cubicecho/graphql-casl/compare/v1.6.0...v1.7.0) (2026-09-04)


### Features

* add validateArgs, argument validation as a rule via Standard Schema ([a509dd8](https://github.com/cubicecho/graphql-casl/commit/a509dd839908ec993ee8e81f58e73ba7fd4eccbc))

# [1.6.0](https://github.com/cubicecho/graphql-casl/compare/v1.5.0...v1.6.0) (2026-09-04)


### Features

* add onDeny filter mode with the standard UNAUTHORIZED_FIELD_OR_TYPE report ([0cee71a](https://github.com/cubicecho/graphql-casl/commit/0cee71aba9933a63de5bb1b9aad9bef381b773e3))
* **apply:** add inPlace mode that guards the schema without rebuilding it ([954d1fd](https://github.com/cubicecho/graphql-casl/commit/954d1fdc1883855ffba21b7ff6b919a75f724fb0))
* **rules:** custom cache keys, createCan cache option and a sync fast path ([dbb0fb0](https://github.com/cubicecho/graphql-casl/commit/dbb0fb03178232be1224fe48b7d13485f40f729e))

# [1.5.0](https://github.com/cubicecho/graphql-casl/compare/v1.4.1...v1.5.0) (2026-09-03)


### Features

* add validateGraphQLRules, schema validation for stored ability rules ([62d78c6](https://github.com/cubicecho/graphql-casl/commit/62d78c69fe6402bd82803aaf5b94b3578b687704))

## [1.4.1](https://github.com/cubicecho/graphql-casl/compare/v1.4.0...v1.4.1) (2026-09-03)


### Bug Fixes

* **codegen:** validate only the options this plugin owns ([1f5652a](https://github.com/cubicecho/graphql-casl/commit/1f5652ac4cbd5fbda919bf43fe5bbe63b019ac1a)), closes [#9](https://github.com/cubicecho/graphql-casl/issues/9)

# [1.4.0](https://github.com/cubicecho/graphql-casl/compare/v1.3.1...v1.4.0) (2026-09-03)


### Bug Fixes

* let a throwing operand lose rather than poison or() and race() ([c025bad](https://github.com/cubicecho/graphql-casl/commit/c025bad9e7e653731621648e82283f185585706c)), closes [#3](https://github.com/cubicecho/graphql-casl/issues/3)


### Features

* add a per-rule cache option with graphql-shield's three levels ([16832c2](https://github.com/cubicecho/graphql-casl/commit/16832c2781bff04ec3dfee9aa18135e025f23a53)), closes [#4](https://github.com/cubicecho/graphql-casl/issues/4)
* add validatePermissions, the cheap half of applyPermissions ([1c786e7](https://github.com/cubicecho/graphql-casl/commit/1c786e7fed56cee290a90761250c19739f342575)), closes [#6](https://github.com/cubicecho/graphql-casl/issues/6)
* give PermissionsMap a usable untyped mode via AnyResolvers ([9ba3a4d](https://github.com/cubicecho/graphql-casl/commit/9ba3a4dd43e2e1475170d57b4675745ac2d8af27)), closes [#5](https://github.com/cubicecho/graphql-casl/issues/5)

## [1.3.1](https://github.com/cubicecho/graphql-casl/compare/v1.3.0...v1.3.1) (2026-09-03)


### Bug Fixes

* deny instead of crashing when a check returns a non-boolean ([a639fbc](https://github.com/cubicecho/graphql-casl/commit/a639fbc584d7feba900c9a13aad41f287985b5b6)), closes [#2](https://github.com/cubicecho/graphql-casl/issues/2)

# [1.3.0](https://github.com/cubicecho/graphql-casl/compare/v1.2.1...v1.3.0) (2026-08-27)


### Features

* add subjectsOf, a zero-argument replacement for createSubjects ([eb06d54](https://github.com/cubicecho/graphql-casl/commit/eb06d54bb68d8b04075dbba546da61d364b28b48))

## [1.2.1](https://github.com/cubicecho/graphql-casl/compare/v1.2.0...v1.2.1) (2026-08-27)


### Bug Fixes

* **release:** publish each workspace in its own npm invocation ([1b0e9fc](https://github.com/cubicecho/graphql-casl/commit/1b0e9fc68748305667a8151ab347d30f737eae72))

# [1.2.0](https://github.com/cubicecho/graphql-casl/compare/v1.1.0...v1.2.0) (2026-08-27)


### Features

* fold the envelop plugin into graphql-casl as a /envelop subpath export ([cd86e70](https://github.com/cubicecho/graphql-casl/commit/cd86e7049b37f5db5dda4f047c6441548d4c5aa0))

# [1.1.0](https://github.com/cubicecho/graphql-casl/compare/v1.0.0...v1.1.0) (2026-08-27)


### Bug Fixes

* point package metadata at the actual repository ([71d46b3](https://github.com/cubicecho/graphql-casl/commit/71d46b3bf6df6700a13fdf2cbef296b182c73e6a))


### Features

* add fallbackRule and wildcard keys to the permissions map ([f9c6083](https://github.com/cubicecho/graphql-casl/commit/f9c608331c30378b1870185fceb135d9c1724ad1))
* add wrap(), composing rules the combinators cannot ([f70ceae](https://github.com/cubicecho/graphql-casl/commit/f70ceaeee4aa6dc031316504888e797fba8bb2fc))
* **graphql-casl-envelop:** add an envelop/Yoga plugin ([37e16cf](https://github.com/cubicecho/graphql-casl/commit/37e16cf38fc0b6f1214c032e68eece19c47f23a3))
* **graphql-casl:** add accessibleBy for row-level filtering ([cd37b90](https://github.com/cubicecho/graphql-casl/commit/cd37b90e36c6e873f7055c94bbb5bff5dcdb7b7b))
* **graphql-casl:** add fallbackError, allowExternalErrors, debug and CASL reasons ([ecb154b](https://github.com/cubicecho/graphql-casl/commit/ecb154ba22612fbbc5877a14dcc365192435e872))
* **graphql-casl:** add optional argument scoping via a /scoping subpath ([7e89ce3](https://github.com/cubicecho/graphql-casl/commit/7e89ce3fa2c620f59c2ae13eb28cf04b976197c4))
* **graphql-casl:** add post-execution rules via canUser.onResult ([df29b06](https://github.com/cubicecho/graphql-casl/commit/df29b06fbed8a9cb4051c650b32f63543f572ea3))
* **graphql-casl:** add rule() and the and/or/not/chain/race combinators ([c70b896](https://github.com/cubicecho/graphql-casl/commit/c70b896c8ed25d67b8c72a81c83d99085b52b4b2))
* **graphql-casl:** drive field rules from CASL field permissions ([3191e1d](https://github.com/cubicecho/graphql-casl/commit/3191e1de3b9be96e81a58dcd33abf1394ac1ebad))
* **graphql-casl:** expose resolvePermissions for other integrations ([fb55986](https://github.com/cubicecho/graphql-casl/commit/fb55986cb22de31c6e6706cdc1655727053aee75))
* **graphql-casl:** mask denied fields instead of throwing ([d355a65](https://github.com/cubicecho/graphql-casl/commit/d355a652a5bf9e8cd6a0deb037da27efea83d175))
* **graphql-casl:** pass parent to getSubjectData for field-level rules ([72b3932](https://github.com/cubicecho/graphql-casl/commit/72b393273244092814c6aedfe889a2b85213ab20))
* guard bare-subject checks and memoize the request ability ([5890794](https://github.com/cubicecho/graphql-casl/commit/5890794fd72881b0856013dfeb8024e99c59dbe1))
* validate the permissions map against the schema ([da137c3](https://github.com/cubicecho/graphql-casl/commit/da137c377d937444084697328d00577f8d3c8b24))

# [1.0.0](https://github.com/vantreeseba/graphql-casl/compare/v0.2.1...v1.0.0) (2026-06-19)


### Bug Fixes

* address code-review findings (matcher, tagging, codegen, IDOR) ([8dec69d](https://github.com/vantreeseba/graphql-casl/commit/8dec69defb751d881f8b79377f4e7a1ae1cf7e76))
* review pass — packaging, codegen peer dep, release auth, docs ([3b29ecd](https://github.com/vantreeseba/graphql-casl/commit/3b29ecdd7488c91d5a6eddd7c4bace627a6051d3))
* tighten AbilityLike typing and fail loud on untagged subjects ([fa93235](https://github.com/vantreeseba/graphql-casl/commit/fa93235c59d321a57c821203c0fcc814e01ea144))


### Features

* **codegen:** add codegen plugin in an npm-workspaces monorepo ([1514c36](https://github.com/vantreeseba/graphql-casl/commit/1514c3670f5eec47dfb91f60db07b71bb21184f0))
* replace MongoAbility with a schema-typed GraphQLAbility ([ca3e6eb](https://github.com/vantreeseba/graphql-casl/commit/ca3e6eb36740d44528fe05bc6fdff8b6b4983a29))
* type getSubjectData against the subject's fields ([8c327aa](https://github.com/vantreeseba/graphql-casl/commit/8c327aa6f663a955200421ee44e463a9d16668bd))


### BREAKING CHANGES

* condition operators are now CASL mongo-style ($in/$gt/$ne/…)
instead of the previous bare names (in/gt/ne); the GqlOperators/GqlConditions/
GqlFieldCondition/GqlConditionsFor types and gqlConditionsMatcher are removed.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
* createCan's second type parameter is now the SubjectMap, not
the ability type, and getSubjectData's args are typed by annotating the
callback parameter instead of passing canUser<Args>(...).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>
* AppAbility and abilityOptions are removed. Build abilities
with createGraphQLAbility/buildGraphQLAbility; conditions now use the
eq/ne/in/nin/gt/gte/lt/lte operator set instead of mongo-query operators.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>

## [0.2.1](https://github.com/vantreeseba/graphql-casl/compare/v0.2.0...v0.2.1) (2026-06-18)


### Bug Fixes

* trigger release ([6e1b745](https://github.com/vantreeseba/graphql-casl/commit/6e1b7458c6d6224f3c2fd32bf203d5688e5e0f5a))

# [0.2.0](https://github.com/vantreeseba/graphql-casl/compare/v0.1.1...v0.2.0) (2026-06-18)


### Bug Fixes

* Change workflow to use OIDC ([9516676](https://github.com/vantreeseba/graphql-casl/commit/9516676a12fa4b5e9757f518dc6a2965e4a09585))
* validate createTyped attrs and return against the named subject ([9f10799](https://github.com/vantreeseba/graphql-casl/commit/9f1079942d6c7e575e1c663cd633f68fc082e897))


### Features

* make createCan type-safe and guard getSubjectData misuse ([4e43b98](https://github.com/vantreeseba/graphql-casl/commit/4e43b986572a3a8781704ad903cfb9532845fd8e))
* validate PermissionsMap keys and add applyPermissions ([409dfd9](https://github.com/vantreeseba/graphql-casl/commit/409dfd932cb473ffd50efa6fb93a9738e044c50e))

## [0.1.1](https://github.com/vantreeseba/graphql-casl/compare/v0.1.0...v0.1.1) (2026-06-17)


### Bug Fixes

* Update version manually to force publish. ([71de95a](https://github.com/vantreeseba/graphql-casl/commit/71de95a79e2b9faca03d42383a0de64aed048244))
