export interface Persistence {
  read<T = unknown>(key: string): T | undefined;
  write<T = unknown>(key: string, value: T): void;
}

/**
 * Namespace preferences under `{prefix}:`. An empty prefix disables persistence.
 * The inspector also works when storage is blocked or unavailable.
 */
export function createPersistence(prefix: string): Persistence {
  const fullKey = (k: string) => `${prefix}:${k}`;
  return {
    read<T = unknown>(key: string): T | undefined {
      if (!prefix) return undefined;
      try {
        const raw = globalThis.localStorage?.getItem(fullKey(key));
        return raw ? JSON.parse(raw) as T : undefined;
      } catch {
        return undefined;
      }
    },
    write<T = unknown>(key: string, value: T): void {
      if (!prefix) return;
      try {
        globalThis.localStorage?.setItem(fullKey(key), JSON.stringify(value));
      } catch {
        // Private windows and sandboxed frames can refuse access or writes.
      }
    },
  };
}
