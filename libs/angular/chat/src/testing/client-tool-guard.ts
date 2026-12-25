import { vi } from 'vitest';
import type {
  ClientToolExecutionGuard,
  ClientToolExecutionRecord,
  ClientToolExecutionStore,
} from '../lib/client-tools/client-tool-execution-guard';

export function makeGuardStore(claimResult: 'claimed' | ClientToolExecutionRecord = 'claimed') {
  return {
    claim: vi.fn<ClientToolExecutionStore['claim']>().mockResolvedValue(claimResult),
    record: vi.fn<ClientToolExecutionStore['record']>().mockResolvedValue(undefined),
    lookup: vi.fn<ClientToolExecutionStore['lookup']>(async () => ({})),
  } satisfies ClientToolExecutionStore;
}

export function makeGuard(store: ClientToolExecutionStore): ClientToolExecutionGuard {
  return { threadId: 'thread-1', store };
}
