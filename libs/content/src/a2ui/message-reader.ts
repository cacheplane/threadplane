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
        end < consumed.length ||
        (end > consumed.length && consumed && !consumed.endsWith('\n'))
      ) {
        store.dispose();
        store = start();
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
