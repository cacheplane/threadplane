// @vitest-environment jsdom
import '@angular/compiler';
import { signal } from '@angular/core';
import { getTestBed, TestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';
import { StrictMode, createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { useAnswerUi, useAnswerUiPart } from './react';
import { injectAnswerUi, injectAnswerUiPart } from './angular';
import type { AnswerUiPart } from './messages';
import { readAnswerUiStream, type AnswerUiHandleOptions, type Program } from './index';

// One second is too short for a render on a busy machine.
const settles = (check: () => void) => waitFor(check, { timeout: 20_000 });

const programs: Program[] = [
  { kind: 'init', selective: true, revision: 1, source: 'fixture' },
];
function setup() {
  const dispose = vi.fn(),
    input = vi.fn();
  const loadRuntime = vi.fn(async () => ({
    readAnswerUiStream,
    createAnswerUi({ onFrame }: AnswerUiHandleOptions) {
      return {
        dispose,
        input,
        install: () =>
          onFrame({ revision: 1, nodes: [{ type: 'text', value: 'Hello' }] }),
        whenFrame: () => Promise.resolve(),
      };
    },
  }));
  return { loadRuntime, dispose, input };
}
test('React owns one runtime across Strict Mode and stable renders, and cleans up replacements', async () => {
  const h = setup();
  const { result, rerender, unmount } = renderHook(
    (source: Program[]) => useAnswerUi(source, { loadRuntime: h.loadRuntime }),
    { wrapper: StrictMode, initialProps: programs }
  );
  await settles(() => expect(result.current.status).toBe('ready'));
  expect(h.loadRuntime).toHaveBeenCalledOnce();
  const first = result.current.input;
  rerender(programs);
  expect(result.current.input).toBe(first);
  expect(h.dispose).not.toHaveBeenCalled();
  rerender([...programs]);
  await settles(() => expect(result.current.status).toBe('ready'));
  first(0, 1);
  expect(h.input).not.toHaveBeenCalled();
  expect(h.dispose).toHaveBeenCalledOnce();
  unmount();
  expect(h.dispose).toHaveBeenCalledTimes(2);
});
test('server rendering does not load a browser runtime', () => {
  const h = setup();
  function Component() {
    return useAnswerUi(programs, { loadRuntime: h.loadRuntime }).status;
  }
  expect(renderToString(createElement(Component))).toContain('idle');
  expect(h.loadRuntime).not.toHaveBeenCalled();
});
test('Angular follows the source signal and releases the active answer with its injector', async () => {
  getTestBed().initTestEnvironment(
    BrowserTestingModule,
    platformBrowserTesting()
  );
  try {
    const h = setup();
    const source = signal<Program[] | null>(null);
    const answer = TestBed.runInInjectionContext(() =>
      injectAnswerUi(source, { loadRuntime: h.loadRuntime })
    );
    TestBed.tick();
    expect(answer.status()).toBe('idle');
    source.set(programs);
    TestBed.tick();
    await settles(() => expect(answer.status()).toBe('ready'));
    expect(answer.frame()?.nodes[0]).toMatchObject({ value: 'Hello' });
    source.set([...programs]);
    TestBed.tick();
    await settles(() => expect(answer.status()).toBe('ready'));
    expect(h.dispose).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    expect(h.dispose).toHaveBeenCalledTimes(2);
  } finally {
    getTestBed().resetTestEnvironment();
  }
});

const body = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';
function block(
  source: string,
  phase: AnswerUiPart['phase'],
  epoch = 0
): AnswerUiPart {
  return {
    type: 'answer-ui',
    key: '0:' + epoch,
    index: 0,
    position: 1,
    epoch,
    source,
    phase,
  };
}
// The real compiler runs here. Only the guest is replaced.
function partSetup() {
  const dispose = vi.fn(),
    install = vi.fn();
  const loadRuntime = vi.fn(async () => ({
    readAnswerUiStream,
    createAnswerUi({ onFrame }: AnswerUiHandleOptions) {
      return {
        dispose,
        input: vi.fn(),
        install(program: Program) {
          install(program);
          onFrame({
            revision: program.revision,
            nodes: [{ type: 'text', value: 'Hello' }],
          });
        },
        whenFrame: () => Promise.resolve(),
      };
    },
  }));
  return { loadRuntime, dispose, install };
}
test('React owns one feed per part key across Strict Mode, follows the block and replaces both on a new key', async () => {
  const h = partSetup();
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  try {
    const { result, rerender, unmount } = renderHook(
      (part: AnswerUiPart) =>
        useAnswerUiPart(part, { loadRuntime: h.loadRuntime }),
      {
        wrapper: StrictMode,
        initialProps: block(body.slice(0, 30), 'streaming'),
      }
    );
    await settles(() => expect(h.loadRuntime).toHaveBeenCalledOnce());
    expect(result.current.status).not.toBe('ready');
    const first = result.current.input;
    rerender(block(body, 'closed'));
    await settles(() => expect(h.install).toHaveBeenCalledOnce());
    expect(result.current.status).toBe('streaming');
    rerender(block(body, 'complete'));
    await settles(() => expect(result.current.status).toBe('ready'));
    // Same key: the same guest, compiled once, never reloaded.
    expect(result.current.input).toBe(first);
    expect(h.loadRuntime).toHaveBeenCalledOnce();
    expect(h.install).toHaveBeenCalledOnce();
    expect(h.dispose).not.toHaveBeenCalled();

    rerender(block(body.replace('Hi', 'Hello'), 'complete', 1));
    await settles(() => expect(h.install).toHaveBeenCalledTimes(2));
    await settles(() => expect(result.current.status).toBe('ready'));
    expect(h.dispose).toHaveBeenCalledOnce();
    expect(result.current.input).not.toBe(first);

    rerender(block(body, 'incomplete', 2));
    await settles(() =>
      expect(result.current.error?.code).toBe('source-failed')
    );
    unmount();
    expect(request).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
test('server rendering a part does not load a runtime or a compiler', () => {
  const h = partSetup();
  function Component() {
    return useAnswerUiPart(block(body, 'complete'), {
      loadRuntime: h.loadRuntime,
    }).status;
  }
  expect(renderToString(createElement(Component))).toContain('idle');
  expect(h.loadRuntime).not.toHaveBeenCalled();
});
test('Angular owns one feed per part key, follows the signal and releases with its injector', async () => {
  getTestBed().initTestEnvironment(
    BrowserTestingModule,
    platformBrowserTesting()
  );
  try {
    const h = partSetup();
    const part = signal(block(body.slice(0, 30), 'streaming'));
    const answer = TestBed.runInInjectionContext(() =>
      injectAnswerUiPart(part, { loadRuntime: h.loadRuntime })
    );
    TestBed.tick();
    await settles(() => expect(h.loadRuntime).toHaveBeenCalledOnce());
    part.set(block(body, 'closed'));
    TestBed.tick();
    await settles(() => expect(h.install).toHaveBeenCalledOnce());
    expect(answer.status()).toBe('streaming');
    part.set(block(body, 'complete'));
    TestBed.tick();
    await settles(() => expect(answer.status()).toBe('ready'));
    expect(answer.frame()?.nodes[0]).toMatchObject({ value: 'Hello' });
    expect(h.loadRuntime).toHaveBeenCalledOnce();
    expect(h.dispose).not.toHaveBeenCalled();

    part.set(block(body.replace('Hi', 'Hello'), 'complete', 1));
    TestBed.tick();
    await settles(() => expect(h.install).toHaveBeenCalledTimes(2));
    await settles(() => expect(answer.status()).toBe('ready'));
    expect(h.dispose).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    expect(h.dispose).toHaveBeenCalledTimes(2);

    const fixed = TestBed.runInInjectionContext(() =>
      injectAnswerUiPart(block(body, 'complete'), { loadRuntime: h.loadRuntime })
    );
    TestBed.tick();
    await settles(() => expect(fixed.status()).toBe('ready'));
  } finally {
    getTestBed().resetTestEnvironment();
  }
});
