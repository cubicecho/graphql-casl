/**
 * Granted scopes: a parent field's authorization, reused by the fields of what it returned.
 *
 * @remarks
 * {@link grants} tags each object a field returned with a named scope for the rest of the request, and
 * {@link granted} is the rule that passes when its `parent` carries it. A grant is **not** transitive:
 * it says nothing about the objects that object's own fields return.
 */

import { isWeakKey, markScope, scopeInfoOf } from './internal.js';
import { type CheckableRule, isThenable, type Rule, rule } from './rules.js';

/**
 * Every live request's grants: the scopes each object was granted, keyed on the request's context.
 *
 * @remarks
 * Both maps are weak, so a request's grants go with its context and no other request sees them.
 */
const grantsByContext = new WeakMap<object, WeakMap<object, Set<string>>>();

/**
 * Tags a resolved value with `scopes`: the object itself, or every object in a list, nested lists
 * included.
 *
 * @param context - The request context.
 * @param value - What the field resolved to; `null` and scalars carry nothing.
 * @param scopes - The scopes to grant.
 */
function tag(context: object, value: unknown, scopes: readonly string[]): void {
  if (!isWeakKey(value)) {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      tag(context, item, scopes);
    }
    return;
  }
  let byObject = grantsByContext.get(context);
  if (!byObject) {
    byObject = new WeakMap();
    grantsByContext.set(context, byObject);
  }
  let held = byObject.get(value);
  if (!held) {
    held = new Set();
    byObject.set(value, held);
  }
  for (const scope of scopes) {
    held.add(scope);
  }
}

/**
 * Whether `parent` was granted `scope` in the request `context` identifies.
 *
 * @param context - The request context.
 * @param parent - The field's parent value.
 * @param scope - The scope to look for.
 * @returns `true` when the grant exists.
 */
function hasGrant(context: unknown, parent: unknown, scope: string): boolean {
  const cannotHoldGrant = !isWeakKey(context) || !isWeakKey(parent);
  if (cannotHoldGrant) {
    return false;
  }
  return grantsByContext.get(context)?.get(parent)?.has(scope) === true;
}

/**
 * The scopes a {@link grants} call names.
 *
 * @param scope - One name or a list of them.
 * @returns The names.
 * @throws If there is none, or one is empty.
 */
function scopesOf(scope: string | readonly string[]): readonly string[] {
  const scopes = typeof scope === 'string' ? [scope] : [...scope];
  if (scopes.length === 0 || scopes.some((name) => typeof name !== 'string' || name === '')) {
    throw new Error('graphql-casl: `grants()` needs a scope name — a non-empty string, or a list of them.');
  }
  return scopes;
}

/**
 * Wraps a rule so that what its field returns is **granted** `scope` for the rest of the request.
 *
 * @param inner - The rule that authorizes the field. Its verdict is unchanged.
 * @param scope - The scope name, or a list of names, to grant.
 * @returns A rule with `inner`'s verdict that also tags what the field returned; not checkable.
 * @throws If `inner` is not a rule, or `scope` names no scope.
 *
 * @remarks
 * A field guarded by {@link granted} then passes on those objects without a check of its own. A denial
 * or a resolver error grants nothing, and neither does a request whose context is not an object. Any rule
 * can be wrapped, but the result decides by running the resolver, so the combinators reject it.
 *
 * @example
 * ```ts
 * Query: { posts: grants(canUser(Actions.read, Subject.Post), 'post') },
 * Post: race(granted('post'), canUser.fields(Actions.read, Subject.Post)),
 * ```
 */
export function grants(inner: Rule, scope: string | readonly string[]): Rule {
  if (typeof inner !== 'function') {
    throw new Error(`graphql-casl: \`grants()\` expects a rule, got ${typeof inner}.`);
  }
  const scopes = scopesOf(scope);

  const granting: Rule = (resolve, parent, args, context, info) => {
    const out = inner(resolve, parent, args, context, info);
    // A context that is not an object cannot key the grants, so nothing is granted.
    if (!isWeakKey(context)) {
      return out;
    }
    if (isThenable(out)) {
      return Promise.resolve(out).then((value) => {
        tag(context, value, scopes);
        return value;
      });
    }
    // Synchronous when the inner rule and the resolver both are.
    tag(context, out, scopes);
    return out;
  };

  // A scoping rule advertises the argument it rewrites, so `applyPermissions` can check the field
  // declares it.
  const scopeInfo = scopeInfoOf(inner);
  if (scopeInfo) {
    markScope(granting, scopeInfo);
  }
  return granting;
}

/**
 * A rule that passes when the field's `parent` was {@link grants | granted} `scope` earlier in this
 * request, and denies with `Forbidden` otherwise.
 *
 * @param scope - The scope name to look for.
 * @returns A checkable, synchronous rule.
 * @throws If `scope` is not a non-empty string.
 *
 * @remarks
 * Put it first in a `race`, so the check behind it runs only for objects that arrived another way. On its
 * own it denies every object that no granting field returned. It needs no `cache`.
 *
 * @example
 * ```ts
 * Post: race(granted('post'), canUser.fields(Actions.read, Subject.Post)),
 * ```
 */
export function granted(scope: string): CheckableRule {
  if (typeof scope !== 'string' || scope === '') {
    throw new Error('graphql-casl: `granted()` needs a scope name — a non-empty string.');
  }
  return rule((parent, _args, context) => hasGrant(context, parent, scope), {
    name: `granted(${scope})`,
  });
}
