/**
 * Doc 21 — message-catalog merge helpers shared by every app's next-intl
 * `src/i18n/request.ts`. Kept in `@rocketcrm/common` (not duplicated per app)
 * since the merge semantics (base catalog < locale file < tenant override)
 * must be identical everywhere the "tenant admin edits a translation and
 * sees it live" acceptance criterion is tested.
 *
 * Exposed via the `@rocketcrm/common/i18n` subpath (same pattern as
 * `./tracing` and `./richtext`) so a jsdom/edge consumer that only needs
 * these two pure functions doesn't pull in the full barrel (pino, OTel,
 * nanoid — none of which belong in a Next.js edge/server-component bundle
 * just for a string merge).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MessageTree = Record<string, any>;

/** Deep-merges nested message namespaces; `override` wins on conflicts. */
export function deepMergeMessages(base: MessageTree, override: MessageTree): MessageTree {
  const result: MessageTree = { ...base };
  for (const key of Object.keys(override)) {
    const overrideValue = override[key];
    const baseValue = base[key];
    if (
      overrideValue !== null &&
      typeof overrideValue === 'object' &&
      !Array.isArray(overrideValue) &&
      baseValue !== null &&
      typeof baseValue === 'object' &&
      !Array.isArray(baseValue)
    ) {
      result[key] = deepMergeMessages(baseValue, overrideValue);
    } else {
      result[key] = overrideValue;
    }
  }
  return result;
}

/**
 * Applies a flat `{ "a.b.c": "value" }` override map (the shape tenant
 * translation overrides are stored/transmitted in) onto a nested message
 * tree, creating intermediate namespaces as needed.
 */
export function applyFlatMessageOverrides(
  messages: MessageTree,
  overrides: Record<string, string>,
): MessageTree {
  let result = messages;
  for (const [dottedKey, value] of Object.entries(overrides)) {
    result = setDeep(result, dottedKey.split('.'), value);
  }
  return result;
}

function setDeep(obj: MessageTree, path: string[], value: string): MessageTree {
  const [head, ...rest] = path;
  if (rest.length === 0) {
    return { ...obj, [head]: value };
  }
  const nested = obj?.[head];
  const nestedObj = nested !== null && typeof nested === 'object' && !Array.isArray(nested) ? nested : {};
  return { ...obj, [head]: setDeep(nestedObj, rest, value) };
}
