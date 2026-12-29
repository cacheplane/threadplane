import {
  ɵmessageReader,
  ɵrecordMessageHistory,
  ɵregisterMessageReader,
  ɵsameMessageHistory,
  type Message,
} from '@threadplane/core';

type Messages = readonly Message[];
type Snapshot = { readonly messages: Messages };

// One immutable base per assistant. Versions point directly to the base,
// never to a chain of earlier versions. One native array anchors the core
// history token when snapshots are materialized in arbitrary order.
interface Prefix {
  readonly base: Messages;
  anchor?: Messages;
}

class Tail {
  constructor(
    readonly prefix: Prefix,
    readonly length: number,
    readonly last: Message
  ) {
    Object.freeze(this);
  }

  at(index: number): Message | undefined {
    const offset = Math.trunc(index) || 0;
    const i = offset < 0 ? this.length + offset : offset;
    return i >= 0 && i < this.length ? rowAt(this, i) : undefined;
  }
}
export type Transcript = Messages | Tail;
const arrays = new WeakMap<Tail, Messages>();

export function rowsOf(snapshot: Snapshot): Transcript {
  const reader = ɵmessageReader(snapshot);
  return reader instanceof Tail ? reader : snapshot.messages;
}
export function rowAt(rows: Transcript, index: number): Message {
  if (rows instanceof Tail)
    return index === rows.length - 1 ? rows.last : rows.prefix.base[index];
  return rows[index];
}

export function withRows<T extends object>(
  fields: T,
  rows: Transcript
): T & Snapshot {
  if (!(rows instanceof Tail)) return Object.assign(fields, { messages: rows });
  const result = Object.defineProperty(fields, 'messages', {
    enumerable: true,
    get: () => asArray(rows),
  }) as T & Snapshot;
  ɵregisterMessageReader(result, rows, rows.prefix);
  return result;
}

export function asArray(rows: Transcript): Messages {
  if (!(rows instanceof Tail)) return rows;
  const prior = arrays.get(rows);
  if (prior) return prior;
  const result = Object.freeze(copyRows(rows));
  const anchor = rows.prefix.anchor;
  if (anchor) ɵrecordMessageHistory(result, anchor);
  else rows.prefix.anchor = result;
  arrays.set(rows, result);
  return result;
}

export function copyRows(rows: Transcript): Message[] {
  if (!(rows instanceof Tail)) return [...rows];
  const values = rows.prefix.base.slice(0, rows.length - 1);
  values.push(rows.last);
  return values;
}

export function appendAssistant(rows: Transcript, last: Message): Transcript {
  return new Tail({ base: asArray(rows) }, rows.length + 1, last);
}
export function replaceAssistant(rows: Transcript, last: Message): Transcript {
  const prefix =
    rows instanceof Tail ? rows.prefix : { base: rows, anchor: rows };
  return new Tail(prefix, rows.length, last);
}
export function appendedTo(rows: Transcript, previous: Transcript): boolean {
  return (
    rows instanceof Tail &&
    rows.length === previous.length + 1 &&
    rows.prefix.base ===
      (previous instanceof Tail ? arrays.get(previous) : previous)
  );
}
export function samePrefix(a: Transcript, b: Transcript): boolean {
  if (a instanceof Tail && b instanceof Tail) return a.prefix === b.prefix;
  if (a instanceof Tail) return a.prefix.anchor === b;
  if (b instanceof Tail) return b.prefix.anchor === a;
  return ɵsameMessageHistory(a, b);
}

// Private consumer path. The public messages field always exposes a native array.
export function readRange(
  snapshot: Snapshot,
  start: number,
  count: number
): Messages {
  const rows = rowsOf(snapshot);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(count) ||
    start < 0 ||
    count < 0
  )
    throw new RangeError('Invalid transcript range');
  const result: Message[] = [];
  for (let i = start; i < Math.min(rows.length, start + count); i++)
    result.push(rowAt(rows, i));
  return Object.freeze(result);
}
export function isShared(rows: Transcript): boolean {
  return rows instanceof Tail;
}
export function hasArray(snapshot: Snapshot): boolean {
  const view = ɵmessageReader(snapshot);
  return !(view instanceof Tail) || arrays.has(view);
}
