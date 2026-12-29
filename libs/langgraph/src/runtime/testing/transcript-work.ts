// Use only in an isolated, sequential spec. Keep the original methods and
// count the indices they actually read, including early exits and spreads.
// Direct numeric loops, small collections and work inside a row are outside
// this budget. No clock or profiler is involved.
const methods = [
  'map',
  'filter',
  'flatMap',
  'every',
  'some',
  'findIndex',
  'find',
  'reduce',
  'forEach',
  'slice',
  'entries',
  'values',
  'findLastIndex',
  'findLast',
  'includes',
  'indexOf',
  'lastIndexOf',
  'reduceRight',
  Symbol.iterator,
] as const;

export async function measureTranscriptWork<T>(
  size: number,
  operation: () => Promise<T>
) {
  let visits = 0;
  let locks = 0;
  const restore: (() => void)[] = [];
  const indices: ProxyHandler<unknown[]> = {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) visits++;
      return Reflect.get(target, key, receiver);
    },
  };
  const freeze = Object.freeze;
  try {
    for (const key of methods) {
      const method = Reflect.get(Array.prototype, key);
      if (typeof method !== 'function') continue;
      Object.defineProperty(Array.prototype, key, {
        value(this: unknown[], ...args: unknown[]) {
          // Match this fixture's wire, normalized, candidate and owned arrays.
          // Leave unrelated runner and SDK arrays alone.
          const first =
            Array.isArray(this) && this.length >= size ? this[0] : undefined;
          const transcript =
            first &&
            typeof first === 'object' &&
            'id' in first &&
            first.id === 'history-0';
          return Reflect.apply(
            method,
            transcript ? new Proxy(this, indices) : this,
            args
          );
        },
      });
      restore.push(() =>
        Object.defineProperty(Array.prototype, key, { value: method })
      );
    }
    Object.freeze = ((value: unknown) => {
      if (
        value &&
        typeof value === 'object' &&
        'id' in value &&
        'generation' in value &&
        Object.keys(value).length === 2
      )
        locks++;
      return freeze(value);
    }) as typeof Object.freeze;
    const result = await operation();
    return { result, visits, locks };
  } finally {
    Object.freeze = freeze;
    for (const reset of restore) reset();
  }
}
