// The thread directory contract is the one `@threadplane/core` defines. It is
// re-exported here so a view that only renders a thread list needs one import.
import type { AgentError } from '@threadplane/core';

export type {
  ProjectEntry,
  ThreadDirectory,
  ThreadDirectorySnapshot,
  ThreadDirectoryStatus,
  ThreadEntry,
} from '@threadplane/core';

/**
 * The display projection of a directory failure.
 * @deprecated Use `AgentError` from `@threadplane/core`; this is the same type.
 */
export type ThreadDirectoryError = AgentError;
