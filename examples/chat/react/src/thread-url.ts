const PARAM = 'thread';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The conversation named by `?thread=`, so a reload reopens it. The id only
 * says which transcript to read. It never authorizes anything: see
 * `provenance.ts`.
 */
export function readThreadId(
  location: Pick<Location, 'search'>
): string | null {
  const value = new URLSearchParams(location.search).get(PARAM);
  return value !== null && UUID.test(value) ? value : null;
}

export function writeThreadId(
  history: Pick<History, 'replaceState' | 'state'>,
  location: Pick<Location, 'href'>,
  threadId: string | null
): void {
  const url = new URL(location.href);
  if (threadId === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, threadId);
  history.replaceState(history.state, '', url);
}
