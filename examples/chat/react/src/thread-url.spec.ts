import { describe, expect, it, vi } from 'vitest';
import { readThreadId, writeThreadId } from './thread-url';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('the conversation in the address bar', () => {
  it('reads a thread id', () => {
    expect(readThreadId({ search: `?thread=${ID}` })).toBe(ID);
  });

  it.each(['', '?thread=', '?thread=../threads', '?thread=abc', '?other=1'])(
    'starts a new conversation for "%s"',
    (search) => {
      expect(readThreadId({ search })).toBeNull();
    }
  );

  it('writes and clears the id without adding a history entry', () => {
    const replaceState = vi.fn();
    const history = { replaceState, state: { kept: true } };
    writeThreadId(history, { href: 'http://127.0.0.1:4340/?x=1' }, ID);
    expect(String(replaceState.mock.calls[0][2])).toBe(
      `http://127.0.0.1:4340/?x=1&thread=${ID}`
    );
    expect(replaceState.mock.calls[0][0]).toEqual({ kept: true });
    writeThreadId(
      history,
      { href: `http://127.0.0.1:4340/?x=1&thread=${ID}` },
      null
    );
    expect(String(replaceState.mock.calls[1][2])).toBe(
      'http://127.0.0.1:4340/?x=1'
    );
  });
});
