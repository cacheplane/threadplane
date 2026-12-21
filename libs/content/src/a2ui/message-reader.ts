import { createA2uiStream, type RuntimeOptions } from '@threadplane/a2ui';
import { createA2uiSurfaces } from './create-surfaces.js';

/** Read a cumulative JSONL message. A replacement starts a fresh, isolated session. */
export function createA2uiMessageReader(options: RuntimeOptions = {}) {
  let store = createA2uiSurfaces(options);
  let consumed = '';
  let rejected = false;
  return {
    read(source: string, streaming: boolean) {
      const end = streaming ? source.lastIndexOf('\n') + 1 : source.length;
      if (
        !source.startsWith(consumed) ||
        end < consumed.length ||
        (end > consumed.length && consumed && !consumed.endsWith('\n'))
      ) {
        store.dispose();
        store = createA2uiSurfaces(options);
        consumed = '';
        rejected = false;
      }
      if (!rejected) {
        // The source is cumulative. Re-read the unfinished line on the next
        // update so the agent can revise it without resetting local edits.
        const stream = createA2uiStream(store);
        try {
          stream.push(source.slice(consumed.length));
          if (!streaming) stream.end();
        } catch {
          rejected = true;
          store.dispose();
        }
      }
      consumed = rejected ? source : source.slice(0, end);
      return { store, rejected };
    },
    dispose() {
      store.dispose();
    },
  };
}
