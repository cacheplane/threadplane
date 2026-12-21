function parsePointer(pointer: string): string[] {
  if (!pointer || pointer === '/') return [];
  return pointer.split('/').filter(Boolean);
}

/**
 * Reads a value from a model using the package's simple slash-separated pointer syntax.
 *
 * Empty string and `/` target the root. Segments are not RFC 6901-unescaped;
 * normalize keys before using pointers that would require `~0` or `~1`.
 *
 * @example
 * ```ts
 * getByPointer({ user: { name: 'Ada' } }, '/user/name'); // 'Ada'
 * ```
 */
export function getByPointer(
  model: Record<string, unknown>,
  pointer: string
): unknown {
  const segments = parsePointer(pointer);
  let current: unknown = model;
  for (const seg of segments) {
    if (
      current == null ||
      typeof current !== 'object' ||
      !Object.hasOwn(current, seg)
    )
      return undefined;
    current = (current as Record<string, unknown>)[seg];
  }
  return current;
}

/**
 * Returns a new model with `value` written at `pointer`.
 *
 * The input model is not mutated. Missing intermediate objects are created.
 *
 * @example
 * ```ts
 * const next = setByPointer({}, '/user/name', 'Ada');
 * ```
 */
export function setByPointer(
  model: Record<string, unknown>,
  pointer: string,
  value: unknown
): Record<string, unknown> {
  const segments = parsePointer(pointer);
  if (segments.length === 0) return value as Record<string, unknown>;

  function clone(obj: unknown, segs: string[], val: unknown): unknown {
    if (segs.length === 0) return val;
    const [head, ...rest] = segs;
    if (['__proto__', 'prototype', 'constructor'].includes(head))
      throw Error('Unsafe pointer');
    const base = obj != null && typeof obj === 'object' ? obj : {};
    const isArray = Array.isArray(base);
    const copy = isArray
      ? [...(base as unknown[])]
      : { ...(base as Record<string, unknown>) };
    (copy as Record<string, unknown>)[head] = clone(
      (base as Record<string, unknown>)[head],
      rest,
      val
    );
    return copy;
  }

  return clone(model, segments, value) as Record<string, unknown>;
}

/**
 * Returns a new model with the key at `pointer` removed.
 *
 * Empty string and `/` clear the whole model. Missing parent paths leave the
 * input model unchanged.
 *
 * @example
 * ```ts
 * const next = deleteByPointer({ user: { name: 'Ada' } }, '/user/name');
 * ```
 */
export function deleteByPointer(
  model: Record<string, unknown>,
  pointer: string
): Record<string, unknown> {
  const segments = parsePointer(pointer);
  if (segments.length === 0) return {};

  const parentPath = segments.slice(0, -1);
  const key = segments[segments.length - 1];

  if (parentPath.length === 0) {
    const copy = { ...model };
    delete copy[key];
    return copy;
  }

  const parent = getByPointer(model, '/' + parentPath.join('/'));
  if (parent == null || typeof parent !== 'object') return model;
  if (Array.isArray(parent)) {
    // Wire deletion preserves array positions.
    const parentCopy = [...(parent as unknown[])];
    if (!Object.hasOwn(parent, key) || !/^(0|[1-9]\d*)$/.test(key))
      return model;
    parentCopy[Number(key)] = null;
    return setByPointer(model, '/' + parentPath.join('/'), parentCopy);
  }
  const parentCopy = { ...(parent as Record<string, unknown>) };
  delete parentCopy[key];
  return setByPointer(model, '/' + parentPath.join('/'), parentCopy);
}
