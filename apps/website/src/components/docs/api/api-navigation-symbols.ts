'use client';

import { useSyncExternalStore } from 'react';
import type { ApiNavigationSymbol } from '../../../lib/api-reference-model';

/**
 * Exports of the import paths a symbol page does not carry. One request serves
 * the whole session: the answer outlives the page that asked for it.
 */
type State =
  | { status: 'idle' | 'loading' | 'failed' }
  | { status: 'ready'; symbols: ApiNavigationSymbol[] };

let state: State = { status: 'idle' };
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

/** Safe to call repeatedly; a failed request is retried on the next call. */
export function loadApiNavigationSymbols(fetcher: typeof fetch = fetch): void {
  if (state.status === 'loading' || state.status === 'ready') return;
  set({ status: 'loading' });
  fetcher('/api/docs-api-symbols')
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as {
        symbols?: ApiNavigationSymbol[];
      };
      if (!Array.isArray(body.symbols)) throw new Error('invalid');
      set({ status: 'ready', symbols: body.symbols });
    })
    .catch(() => set({ status: 'failed' }));
}

export function useApiNavigationSymbols(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state
  );
}

/** Test seam: forget the session's answer. */
export function resetApiNavigationSymbols(): void {
  state = { status: 'idle' };
}
