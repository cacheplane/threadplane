import { createA2uiStream, decodeA2ui, type Inbound } from '../v1/protocol.js';
/** Incremental JSONL parser. Call end to flush a final line without a newline. */
export interface A2uiMessageParser {
  push(chunk: string): Inbound[];
  end(): Inbound[];
}
/** Strict 1.0 JSONL framing. Malformed or unversioned input closes the reader. */
export function createA2uiMessageParser(): A2uiMessageParser {
  const queue: Inbound[] = [];
  const stream = createA2uiStream({
    apply(frame) {
      queue.push(decodeA2ui(frame));
    },
  });
  return {
    push(chunk) {
      stream.push(chunk);
      return queue.splice(0);
    },
    end() {
      stream.end();
      return queue.splice(0);
    },
  };
}
