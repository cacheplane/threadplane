import type { Message, ɵMessageReader } from '@threadplane/core';

/** Absolute lookup for neighbors and navigation. Negative indexes must
 * never wrap to the other end of the transcript. */
export function rowAt(rows: ɵMessageReader, index: number): Message | undefined {
  return index < 0 ? undefined : rows.at(index);
}

/** Bounded loops over a dense transcript must have a row at every index. */
export function requireRow(rows: ɵMessageReader, index: number): Message {
  const message = rowAt(rows, index);
  if (!message) throw new RangeError('Missing transcript row at index ' + index);
  return message;
}

export function findRow(rows: ɵMessageReader, matches: (message: Message) => boolean): number {
  for (let i = 0; i < rows.length; i++) {
    const message = rows.at(i);
    if (message && matches(message)) return i;
  }
  return -1;
}
