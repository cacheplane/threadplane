import { createA2uiStream, type RuntimeOptions } from '@threadplane/a2ui';
import { createA2uiSurfaces } from './create-surfaces.js';

/** Read cumulative message text. Only a host-owned live transport may execute RPC. */
export function createA2uiMessageReader(options: RuntimeOptions = {}) {
  function start() {
    return createA2uiSurfaces({
      ...options,
      disableRpc: true,
      send: (frame, metadata) => options.send?.(frame, metadata),
    });
  }
  let store = start();
  let consumed = '';
  let rejected = false;
  // Set when a read from the start of a streaming message was rejected. More
  // text cannot change that, so starting over for each chunk would only
  // compile the catalogs and report the same error again.
  let settled = false;
  return {
    /** Reuse edits across equivalent bindings. Changes to policy or catalogs start a new session. */
    read(source: string, streaming: boolean, next: RuntimeOptions = options) {
      const changed =
        next !== options &&
        (Object.keys({ ...options, ...next }) as (keyof RuntimeOptions)[]).some(
          (key) => key !== 'send' && !Object.is(options[key], next[key])
        );
      options = next;
      const end = streaming ? source.lastIndexOf('\n') + 1 : source.length;
      if (
        changed ||
        !source.startsWith(consumed) ||
        (!settled &&
          (end < consumed.length ||
            (end > consumed.length && consumed && !consumed.endsWith('\n'))))
      ) {
        store.dispose();
        store = start();
        consumed = '';
        rejected = false;
        settled = false;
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
          // Edits made since an earlier read can cause a rejection, and a
          // final read ends a line that may still grow. Replay those once.
          settled = streaming && !consumed;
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
