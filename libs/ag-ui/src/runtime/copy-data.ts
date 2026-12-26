/** Copies portable data by occurrence, with linear cost in the traversed graph.
 * Admission does not trust frozen external parents or retain identity caches. */
export function copyData(
  value: unknown,
  freeze: boolean,
  ancestors = new Set<object>()
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  if (typeof value !== 'object')
    throw new TypeError('Portable data must be plain data');
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (
    array
      ? prototype !== Array.prototype
      : prototype !== Object.prototype && prototype !== null
  ) {
    throw new TypeError('Portable data must use plain objects or arrays');
  }
  if (ancestors.has(value))
    throw new TypeError('Portable data must be acyclic');
  ancestors.add(value);
  try {
    const copy = array ? new Array(value.length) : Object.create(prototype);
    for (const key of Object.keys(value)) {
      // Define data properties directly: __proto__ and constructor are payload.
      Object.defineProperty(copy, key, {
        value: copyData(
          (value as Record<string, unknown>)[key],
          freeze,
          ancestors
        ),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return freeze ? Object.freeze(copy) : copy;
  } finally {
    ancestors.delete(value);
  }
}

// The deepest arguments recorded in this repository have a few levels. What
// reads them recurses, and overflows the stack at a few thousand.
export const maxArgumentDepth = 128;
export const tooDeep = 'Arguments nested too deeply';

/** Whether a parsed value nests few enough levels to be read by recursion. */
export function withinDepth(value: unknown, levels = maxArgumentDepth): boolean {
  return (
    typeof value !== 'object' ||
    value === null ||
    (levels > 0 &&
      Object.values(value).every((item) => withinDepth(item, levels - 1)))
  );
}
