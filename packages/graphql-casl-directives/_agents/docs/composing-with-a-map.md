# Compose with a hand-written map

`permissionsFromDirectives` returns a plain map, so a rule that SDL cannot name goes in a hand-written entry spread next to it.

Spread the type's entry as well as the map. Object spread is shallow, so a type key in your object replaces the whole directive-derived entry for that type.

```ts
import { applyPermissions, deny, type PermissionsMap } from '@vantreeseba/graphql-casl';
import { permissionsFromDirectives } from '@vantreeseba/graphql-casl-directives';
import { baseSchema, canUser, rules } from './directive-schema.js';

const fromDirectives = permissionsFromDirectives(baseSchema, { can: canUser, rules });

const permissions: PermissionsMap = {
  ...fromDirectives,
  Query: {
    ...fromDirectives.Query,
    // needs the resolver's result, so it is not nameable from SDL
    note: canUser.onResult('read', 'Note'),
  },
  // the ability's field lists decide every field of User
  User: canUser.fields('read', 'User'),
};

export const schema = applyPermissions(baseSchema, permissions, { fallbackRule: deny });
```

A spread entry replaces a directive on the same field; it does not add to it. To keep both, combine them: `wrap(directiveRule, canUser.onResult('read', 'Note'))`.
