import { requiredElement } from '../../test/required-element';
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
  waitFor,
} from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  a2uiMessageReports,
  type A2uiMessageReport,
  type A2uiReportFinding,
} from '../devtools/a2ui-message-reports';
import { ChatDebug } from './chat-debug';
import type { ChatDebugProps, DebugSelection } from './types';
const selection: DebugSelection = {
  contextKey: 'owner',
  pageGeneration: 1,
  rowKey: 'row',
};
const base = {
  contextKey: 'owner',
  defaultOpen: true,
  current: { contextKey: 'owner', status: 'ready', values: { current: 'now' } },
  checkpointPage: {
    contextKey: 'owner',
    pageGeneration: 1,
    rows: [{ rowKey: 'row', label: 'Checkpoint A', inspectable: true }],
    truncated: false,
  },
  selection,
  inspection: { status: 'ready', selection, values: { historical: 'then' } },
} satisfies ChatDebugProps;
it('reports the active dock, resizes by keyboard and releases space on close', () => {
  const onDockSizeChange = vi.fn();
  const v = render(<ChatDebug {...base} onDockSizeChange={onDockSizeChange} />);
  const handle = v.getByRole('separator', { name: 'Resize chat debug' });
  const panel = v.getByRole('region', { name: 'Chat debug' });
  Object.defineProperty(panel, 'offsetWidth', { value: 360 });
  fireEvent.keyDown(handle, { key: 'ArrowLeft' });
  expect(panel.style.width).toBe('376px');
  fireEvent.click(v.getByRole('button', { name: 'Dock left' }));
  expect(onDockSizeChange).toHaveBeenLastCalledWith('left', 360);
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(panel.style.width).toBe('376px');
  fireEvent.click(v.getByRole('button', { name: 'Dock bottom' }));
  expect(handle.getAttribute('aria-orientation')).toBe('horizontal');
  expect(panel.style.width).toBe('');
  Object.defineProperty(panel, 'offsetHeight', { value: 260 });
  fireEvent.keyDown(handle, { key: 'ArrowUp' });
  expect(panel.style.height).toBe('276px');
  fireEvent.click(v.getByRole('button', { name: 'Close debug panel' }));
  expect(onDockSizeChange).toHaveBeenLastCalledWith('bottom', 0);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  for (const { key } of a2uiMessageReports.getSnapshot())
    a2uiMessageReports.remove(key);
});
it('compares the matched historical checkpoint before current state in a collapsed passive disclosure', () => {
  const onRefresh = vi.fn(() => undefined);
  const onInspect = vi.fn(() => undefined);
  const v = render(
    <ChatDebug {...base} onRefresh={onRefresh} onInspect={onInspect} />
  );
  const summary = v.getByText('Compare selected checkpoint with current state');
  expect(summary.closest('details')?.open).toBe(false);
  fireEvent.click(summary);
  const comparison = v.getByRole('region', {
    name: 'Selected checkpoint to current state',
  });
  expect(
    JSON.parse(String(comparison.querySelector('pre')?.textContent))
  ).toEqual([
    { kind: 'removed', path: '/historical', before: 'then' },
    { kind: 'added', path: '/current', after: 'now' },
  ]);
  expect(onRefresh).not.toHaveBeenCalled();
  expect(onInspect).not.toHaveBeenCalled();
  expect(comparison.querySelector('button')).toBeNull();
});
it('retires checkpoint comparison immediately on all unavailable and mismatched ownership states', () => {
  const v = render(<ChatDebug {...base} />);
  const page = base.checkpointPage;
  if (!page) throw new Error('Missing fixture page');
  const changes: Partial<ChatDebugProps>[] = [
    { current: { contextKey: 'owner', status: 'unknown' } },
    { current: { contextKey: 'owner', status: 'unavailable' } },
    { current: { contextKey: 'other', status: 'ready', values: {} } },
    { inspection: { status: 'idle' } },
    { inspection: { status: 'loading', selection } },
    { inspection: { status: 'error', selection, message: 'Failed' } },
    { inspection: { status: 'unavailable', selection } },
    {
      inspection: {
        status: 'ready',
        selection: { ...selection, pageGeneration: 2 },
        values: {},
      },
    },
    {
      inspection: {
        status: 'ready',
        selection: { ...selection, contextKey: 'other' },
        values: {},
      },
    },
    {
      inspection: {
        status: 'ready',
        selection: { ...selection, rowKey: 'other' },
        values: {},
      },
    },
    { checkpointPage: undefined },
    { checkpointPage: { ...page, contextKey: 'other' } },
    { checkpointPage: { ...page, pageGeneration: 2 } },
    {
      checkpointPage: {
        ...page,
        rows: [{ ...page.rows[0], inspectable: false }],
      },
    },
    { selection: undefined },
    { contextKey: 'other' },
  ];
  for (const changed of changes) {
    v.rerender(<ChatDebug {...base} />);
    expect(
      v.getByText('Compare selected checkpoint with current state')
    ).toBeTruthy();
    v.rerender(<ChatDebug {...base} {...changed} />);
    expect(
      v.queryByText('Compare selected checkpoint with current state')
    ).toBeNull();
    expect(
      v.queryByRole('region', { name: 'Selected checkpoint to current state' })
    ).toBeNull();
  }
});
it('separates observed current and controlled historical values with identity', () => {
  const v = render(<ChatDebug {...base} />);
  expect(v.getByRole('heading', { name: 'Current state' })).toBeTruthy();
  expect(
    v.getByRole('heading', { name: 'Selected checkpoint: Checkpoint A' })
  ).toBeTruthy();
  expect(v.getByText(/"current":"now"/)).toBeTruthy();
  expect(v.getByText(/"historical":"then"/)).toBeTruthy();
});
it('distinguishes unknown, unavailable, empty state, unloaded and empty history', () => {
  const v = render(
    <ChatDebug
      {...base}
      current={{ contextKey: 'owner', status: 'unknown' }}
      checkpointPage={undefined}
    />
  );
  expect(v.getByText('Current state has not been observed.')).toBeTruthy();
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  expect(v.getByText('Checkpoint page has not been loaded.')).toBeTruthy();
  v.rerender(
    <ChatDebug
      {...base}
      current={{ contextKey: 'owner', status: 'unavailable' }}
      checkpointPage={{ ...base.checkpointPage, rows: [] }}
    />
  );
  expect(v.getByText('No saved checkpoints in this page.')).toBeTruthy();
  fireEvent.click(v.getByRole('tab', { name: 'State' }));
  expect(v.getByText('Current state is unavailable.')).toBeTruthy();
  v.rerender(
    <ChatDebug
      {...base}
      current={{ contextKey: 'owner', status: 'ready', values: {} }}
    />
  );
  expect(v.getByText('{}')).toBeTruthy();
});
it('suppresses mismatched context, page, row and error inspection', () => {
  const v = render(<ChatDebug {...base} contextKey="other" />);
  expect(v.queryByText(/"now"/)).toBeNull();
  expect(v.queryByText(/"then"/)).toBeNull();
  for (const changed of [
    { contextKey: 'other' },
    { pageGeneration: 2 },
    { rowKey: 'missing' },
  ]) {
    v.rerender(
      <ChatDebug
        {...base}
        inspection={{
          status: 'ready',
          selection: { ...selection, ...changed },
          values: { stale: 'secret' },
        }}
      />
    );
    expect(v.queryByText(/secret/)).toBeNull();
    v.rerender(
      <ChatDebug
        {...base}
        inspection={{
          status: 'error',
          selection: { ...selection, ...changed },
          message: 'stale failure',
        }}
      />
    );
    expect(v.queryByText('stale failure')).toBeNull();
  }
});
it('offers replay and fork only when asked, and notifies once with the exact row token', () => {
  const onInspect = vi.fn(() => undefined);
  const onReplay = vi.fn(() => undefined);
  const onFork = vi.fn(() => undefined);
  const plain = render(<ChatDebug {...base} onInspect={onInspect} />);
  fireEvent.click(plain.getByRole('tab', { name: 'Timeline' }));
  expect(plain.queryByRole('button', { name: /^(Replay|Fork) / })).toBeNull();
  plain.unmount();
  const v = render(
    <ChatDebug
      {...base}
      onInspect={onInspect}
      onReplay={onReplay}
      onFork={onFork}
    />
  );
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  expect(onReplay).not.toHaveBeenCalled();
  const row = v
    .getByRole('button', { name: 'Inspect Checkpoint A' })
    .closest('li') as HTMLElement;
  expect(
    [...row.querySelectorAll('button')].map((node) => node.textContent)
  ).toEqual([
    'Inspect Checkpoint A',
    'Replay Checkpoint A',
    'Fork Checkpoint A',
  ]);
  for (const node of row.querySelectorAll('button'))
    expect(node.getAttribute('type')).toBe('button');
  fireEvent.click(v.getByRole('button', { name: 'Replay Checkpoint A' }));
  fireEvent.click(v.getByRole('button', { name: 'Fork Checkpoint A' }));
  expect(onReplay.mock.calls).toEqual([[selection]]);
  expect(onFork.mock.calls).toEqual([[selection]]);
  expect(onInspect).not.toHaveBeenCalled();
  v.rerender(<ChatDebug {...base} onFork={onFork} />);
  expect(v.queryByRole('button', { name: 'Replay Checkpoint A' })).toBeNull();
  expect(v.getByRole('button', { name: 'Fork Checkpoint A' })).toBeTruthy();
});
it('disables replay and fork while busy and for a row that cannot be inspected', () => {
  const onReplay = vi.fn(() => undefined);
  const onFork = vi.fn(() => undefined);
  const page = {
    ...base.checkpointPage,
    rows: [
      { rowKey: 'row', label: 'Checkpoint A', inspectable: true },
      { rowKey: 'dup', label: 'Checkpoint B', inspectable: false },
    ],
  };
  const v = render(
    <ChatDebug
      {...base}
      checkpointPage={page}
      onReplay={onReplay}
      onFork={onFork}
    />
  );
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  const disabled = (name: string) =>
    (v.getByRole('button', { name }) as HTMLButtonElement).disabled;
  expect([
    disabled('Replay Checkpoint A'),
    disabled('Fork Checkpoint A'),
  ]).toEqual([false, false]);
  expect([
    disabled('Replay Checkpoint B'),
    disabled('Fork Checkpoint B'),
  ]).toEqual([true, true]);
  fireEvent.click(v.getByRole('button', { name: 'Fork Checkpoint B' }));
  v.rerender(
    <ChatDebug
      {...base}
      checkpointPage={page}
      activity={{ busy: true }}
      onReplay={onReplay}
      onFork={onFork}
    />
  );
  expect([
    disabled('Replay Checkpoint A'),
    disabled('Fork Checkpoint A'),
  ]).toEqual([true, true]);
  fireEvent.click(v.getByRole('button', { name: 'Replay Checkpoint A' }));
  expect(onReplay).not.toHaveBeenCalled();
  expect(onFork).not.toHaveBeenCalled();
});
it('only explicit refresh and inspect notify once with exact tokens', () => {
  const onRefresh = vi.fn(() => undefined);
  const onInspect = vi.fn(() => undefined);
  const v = render(
    <ChatDebug {...base} onRefresh={onRefresh} onInspect={onInspect} />
  );
  fireEvent.click(v.getByRole('button', { name: 'Dock bottom' }));
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  expect(onRefresh).not.toHaveBeenCalled();
  expect(onInspect).not.toHaveBeenCalled();
  fireEvent.click(v.getByRole('button', { name: 'Refresh checkpoints' }));
  fireEvent.click(v.getByRole('button', { name: 'Inspect Checkpoint A' }));
  expect(onRefresh.mock.calls).toEqual([
    [{ contextKey: 'owner', pageGeneration: 1 }],
  ]);
  expect(onInspect.mock.calls).toEqual([[selection]]);
  fireEvent.click(v.getByRole('button', { name: 'Close debug panel' }));
  fireEvent.click(v.getByRole('button', { name: 'Open debug panel' }));
  v.unmount();
  expect(onRefresh).toHaveBeenCalledOnce();
  expect(onInspect).toHaveBeenCalledOnce();
});
it('disables read controls while busy and unavailable rows', () => {
  const v = render(
    <ChatDebug
      {...base}
      activity={{ busy: true, status: 'Reading' }}
      onRefresh={() => undefined}
      onInspect={() => undefined}
    />
  );
  expect(
    (
      v.getByRole('button', {
        name: 'Refresh checkpoints',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  expect(
    (
      v.getByRole('button', {
        name: 'Inspect Checkpoint A',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  expect(v.getByText('Reading')).toBeTruthy();
});
it('copies exactly the bounded displayed projection and reports resolved/rejected writes', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const v = render(
    <ChatDebug
      {...base}
      current={{
        contextKey: 'owner',
        status: 'ready',
        values: { big: 'x'.repeat(10000) },
      }}
    />
  );
  expect(v.getByText(/Display truncated/)).toBeTruthy();
  await act(async () =>
    fireEvent.click(
      v.getByRole('button', { name: 'Copy displayed current state' })
    )
  );
  expect(writeText).toHaveBeenCalledWith(
    requiredElement(v.container.querySelector('pre')).textContent
  );
  expect(
    new TextEncoder().encode(writeText.mock.calls[0][0]).length
  ).toBeLessThanOrEqual(32768);
  expect(v.getByText('Copied displayed projection.')).toBeTruthy();
  writeText.mockRejectedValueOnce(new Error('denied'));
  await act(async () =>
    fireEvent.click(
      v.getByRole('button', { name: 'Copy displayed current state' })
    )
  );
  expect(v.getByText('Could not copy displayed projection.')).toBeTruthy();
});
it('page replacement clears historical expansion and stale clipboard feedback', async () => {
  let finish!: () => void;
  const writeText = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      })
  );
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const v = render(<ChatDebug {...base} />);
  const detail = requiredElement(v.getByText('Displayed checkpoint values').closest('details'));
  detail.open = true;
  fireEvent.click(
    v.getByRole('button', { name: 'Copy displayed checkpoint values' })
  );
  v.rerender(
    <ChatDebug
      {...base}
      checkpointPage={{ ...base.checkpointPage, pageGeneration: 2 }}
    />
  );
  expect(v.queryByText(/"then"/)).toBeNull();
  await act(async () => finish());
  expect(v.queryByText('Copied displayed projection.')).toBeNull();
  v.rerender(<ChatDebug {...base} />);
  expect(
    requiredElement(v.getByText('Displayed checkpoint values').closest('details')).open
  ).toBe(false);
});
it('links tabs and supports scoped keyboard focus and user-close restoration', () => {
  const v = render(<ChatDebug {...base} />);
  const state = v.getByRole('tab', { name: 'State' });
  state.focus();
  fireEvent.keyDown(state, { key: 'End' });
  const timeline = v.getByRole('tab', { name: 'Timeline' });
  expect(document.activeElement).toBe(timeline);
  expect(timeline.getAttribute('aria-controls')).toBe(
    v.getByRole('tabpanel').id
  );
  fireEvent.keyDown(timeline, { key: 'Home' });
  expect(document.activeElement).toBe(state);
  fireEvent.keyDown(state, { key: 'Escape' });
  expect(v.queryByRole('region', { name: 'Chat debug' })).toBeNull();
  expect(document.activeElement).toBe(
    v.getByRole('button', { name: 'Open debug panel' })
  );
});
it.each([false, true])(
  'activates an outside action before dismissal (stopped propagation: %s)',
  async (stopPropagation) => {
    const action = vi.fn();
    const v = render(
      <>
        <button
          type="button"
          onClick={(event) => {
            if (stopPropagation) event.stopPropagation();
            action(v.queryByRole('region', { name: 'Chat debug' }) !== null);
          }}
        >
          Outside action
        </button>
        <ChatDebug {...base} />
      </>
    );
    const outside = v.getByRole('button', { name: 'Outside action' });
    fireEvent.pointerDown(outside);
    fireEvent.click(outside);
    expect(action).toHaveBeenCalledOnce();
    expect(action).toHaveBeenCalledWith(true);
    await waitFor(() =>
      expect(v.queryByRole('region', { name: 'Chat debug' })).toBeNull()
    );
  }
);

it('does not persist a deferred outside dismissal after the owning view unmounts', async () => {
  const saved = JSON.stringify({ open: true, dock: 'right', tab: 'state' });
  localStorage.setItem('dismissal-owner', saved);
  const v = render(
    <>
      <button type="button" onClick={() => v.unmount()}>
        Leave view
      </button>
      <ChatDebug {...base} storageKey="dismissal-owner" />
    </>
  );
  await act(async () => {
    fireEvent.click(v.getByRole('button', { name: 'Leave view' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(localStorage.getItem('dismissal-owner')).toBe(saved);
});

it('outside pointer respects composed paths, independent roots and outside focus', async () => {
  const v = render(
    <>
      <ChatDebug {...base} />
      <ChatDebug {...base} />
      <button>Outside</button>
    </>
  );
  const regions = v.getAllByRole('region', { name: 'Chat debug' });
  fireEvent.pointerDown(within(regions[1]).getByRole('tab', { name: 'State' }));
  fireEvent.click(within(regions[1]).getByRole('tab', { name: 'State' }));
  await waitFor(() =>
    expect(v.getAllByRole('region', { name: 'Chat debug' })).toHaveLength(1)
  );
  const outside = v.getByRole('button', { name: 'Outside' });
  outside.focus();
  fireEvent.pointerDown(outside);
  fireEvent.click(outside);
  await waitFor(() =>
    expect(v.queryByRole('region', { name: 'Chat debug' })).toBeNull()
  );
  expect(document.activeElement).toBe(outside);
  fireEvent.keyDown(outside, { key: 'Escape' });
});
it('can lead with Timeline while keeping a saved State selection', () => {
  const view = render(<ChatDebug {...base} defaultTab="timeline" />);
  const timeline = view.getByRole('tab', { name: 'Timeline' });
  expect(view.getAllByRole('tab')[0]).toBe(timeline);
  expect(timeline.getAttribute('aria-selected')).toBe('true');
  fireEvent.keyDown(timeline, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(view.getByRole('tab', { name: 'State' }));
  fireEvent.keyDown(requiredElement(document.activeElement), { key: 'Home' });
  expect(timeline.getAttribute('aria-selected')).toBe('true');

  const key = 'timeline-first';
  localStorage.setItem(key, JSON.stringify({ open: true, dock: 'right', tab: 'state' }));
  view.rerender(<ChatDebug {...base} storageKey={key} defaultTab="timeline" />);
  expect(view.getByRole('tab', { name: 'State', selected: true })).toBeTruthy();
  localStorage.removeItem(key);
});

it('SSR markup uses data/defaults; hydration restores prefs without overwriting them', async () => {
  const saved = JSON.stringify({ open: true, dock: 'bottom', tab: 'timeline' });
  localStorage.setItem('app-debug', saved);
  const props = { ...base, defaultOpen: false, storageKey: 'app-debug' };
  const html = renderToString(<ChatDebug {...props} />);
  expect(html).not.toContain('role="region"');
  const container = document.createElement('div');
  document.body.append(container);
  container.innerHTML = html;
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(container, <ChatDebug {...props} />);
  });
  expect(container.querySelector('[data-dock="bottom"]')).toBeTruthy();
  expect(container.textContent).toContain('Checkpoint A');
  expect(localStorage.getItem('app-debug')).toBe(saved);
  await act(async () => root.unmount());
  container.remove();
});
it('survives denied localStorage property acquisition', () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(() =>
    render(<ChatDebug {...base} storageKey="denied" />)
  ).not.toThrow();
});

it('restores preferences once per key despite StrictMode replay or changed defaults', () => {
  const get = vi.spyOn(Storage.prototype, 'getItem');
  const v = render(
    <StrictMode>
      <ChatDebug {...base} storageKey="once" />
    </StrictMode>
  );
  v.rerender(
    <StrictMode>
      <ChatDebug {...base} defaultOpen={false} storageKey="once" />
    </StrictMode>
  );
  expect(get.mock.calls.filter(([key]) => key === 'once')).toHaveLength(1);
  expect(v.getByRole('region', { name: 'Chat debug' })).toBeTruthy();
  v.rerender(<ChatDebug {...base} storageKey="different" />);
  expect(get.mock.calls.filter(([key]) => key === 'different')).toHaveLength(1);
});
it('suppresses controlled historical ready values for unavailable and undisplayed rows', () => {
  const v = render(
    <ChatDebug
      {...base}
      checkpointPage={{
        ...base.checkpointPage,
        rows: [{ ...base.checkpointPage.rows[0], inspectable: false }],
      }}
    />
  );
  expect(v.queryByText(/"historical"/)).toBeNull();
  const rows = Array.from({ length: 10 }, (_, i) => ({
    rowKey: `other${i}`,
    label: 'Other',
    inspectable: true,
  }));
  v.rerender(
    <ChatDebug
      {...base}
      checkpointPage={{
        ...base.checkpointPage,
        rows: [...rows, base.checkpointPage.rows[0]],
      }}
    />
  );
  expect(v.queryByText(/"historical"/)).toBeNull();
});

it('ignores clipboard completion after unmount and reports a missing clipboard', async () => {
  let finish!: () => void;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    },
  });
  const v = render(<ChatDebug {...base} />);
  fireEvent.click(
    v.getByRole('button', { name: 'Copy displayed checkpoint values' })
  );
  v.unmount();
  await act(async () => finish());
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: undefined,
  });
  const next = render(<ChatDebug {...base} />);
  await act(async () =>
    fireEvent.click(
      next.getByRole('button', { name: 'Copy displayed current state' })
    )
  );
  expect(next.getByText('Could not copy displayed projection.')).toBeTruthy();
});
it('refreshes unloaded pages with null generation and leaves selection controlled', () => {
  const onRefresh = vi.fn(() => undefined);
  const onInspect = vi.fn(() => undefined);
  const v = render(
    <ChatDebug
      {...base}
      checkpointPage={undefined}
      selection={undefined}
      onRefresh={onRefresh}
      onInspect={onInspect}
    />
  );
  fireEvent.click(v.getByRole('button', { name: 'Refresh checkpoints' }));
  expect(onRefresh.mock.calls).toEqual([
    [{ contextKey: 'owner', pageGeneration: null }],
  ]);
  v.rerender(
    <ChatDebug
      {...base}
      selection={undefined}
      onRefresh={onRefresh}
      onInspect={onInspect}
    />
  );
  fireEvent.click(v.getByRole('tab', { name: 'Timeline' }));
  fireEvent.click(v.getByRole('button', { name: 'Inspect Checkpoint A' }));
  fireEvent.click(v.getByRole('tab', { name: 'State' }));
  expect(
    v.queryByRole('heading', { name: 'Selected checkpoint: Checkpoint A' })
  ).toBeNull();
  expect(onInspect.mock.calls).toEqual([[selection]]);
});
it('server renders supplied values without browser effects or notifications', () => {
  const onRefresh = vi.fn(() => undefined);
  const onInspect = vi.fn(() => undefined);
  const html = renderToString(
    <ChatDebug {...base} onRefresh={onRefresh} onInspect={onInspect} />
  );
  expect(html).toContain('Current state');
  expect(html).toContain('historical');
  expect(html).toContain('Checkpoint A');
  expect(onRefresh).not.toHaveBeenCalled();
  expect(onInspect).not.toHaveBeenCalled();
});
it('uses composed pointer paths and arrow keys only within its own panel', () => {
  const v = render(<ChatDebug {...base} />);
  const root = requiredElement(v.container.firstElementChild);
  const event = new Event('pointerdown', { bubbles: true });
  Object.defineProperty(event, 'composedPath', {
    value: () => [root, document],
  });
  fireEvent(document, event);
  expect(v.getByRole('region', { name: 'Chat debug' })).toBeTruthy();
  const state = v.getByRole('tab', { name: 'State' });
  state.focus();
  fireEvent.keyDown(state, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(v.getByRole('tab', { name: 'Timeline' }));
  fireEvent.keyDown(requiredElement(document.activeElement), { key: 'ArrowLeft' });
  expect(document.activeElement).toBe(state);
});

it.each([false, true])(
  'resets equal-text projections on source replacement (StrictMode=%s)',
  async (strict) => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const value = (length: number) => {
      const panel = (
        <ChatDebug
          {...base}
          inspection={{
            status: 'ready',
            selection,
            values: 'x'.repeat(length),
          }}
        />
      );
      return strict ? <StrictMode>{panel}</StrictMode> : panel;
    };
    const view = render(value(2000));
    const disclosure = () =>
      requiredElement(view.getByText('Displayed checkpoint values').closest('details'));
    const copyButton = () =>
      view.getByRole('button', {
        name: 'Copy displayed checkpoint values',
      }) as HTMLButtonElement;
    disclosure().open = true;
    const originalText = requiredElement(disclosure().querySelector('pre')).textContent;
    await act(async () => fireEvent.click(copyButton()));
    expect(view.getByText('Copied displayed projection.')).toBeTruthy();
    view.rerender(value(2001));
    expect(requiredElement(disclosure().querySelector('pre')).textContent).toBe(originalText);
    expect(view.getByText(/Display truncated/)).toBeTruthy();
    expect.soft(disclosure().open).toBe(false);
    expect.soft(view.queryByText('Copied displayed projection.')).toBeNull();

    // Equal projected bytes cannot transfer ownership of an earlier pending copy.
    view.rerender(value(2000));
    let finish!: () => void;
    writeText.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    disclosure().open = true;
    fireEvent.click(copyButton());
    expect(copyButton().disabled).toBe(true);
    view.rerender(value(2001));
    expect(requiredElement(disclosure().querySelector('pre')).textContent).toBe(originalText);
    expect.soft(disclosure().open).toBe(false);
    expect.soft(copyButton().disabled).toBe(false);
    await act(async () => finish());
    expect.soft(view.queryByText('Copied displayed projection.')).toBeNull();
    expect.soft(copyButton().disabled).toBe(false);
  }
);

it('can be driven by its owner: controlled open, initial dock and no launcher', () => {
  const onOpenChange = vi.fn();
  const v = render(
    <ChatDebug
      {...base}
      defaultOpen={false}
      open
      launcher="none"
      defaultDock="bottom"
      onOpenChange={onOpenChange}
    />
  );
  expect(
    v.getByRole('region', { name: 'Chat debug' }).getAttribute('data-dock')
  ).toBe('bottom');
  expect(
    v.queryByRole('button', { name: /^(Open|Hide) debug panel$/ })
  ).toBeNull();
  fireEvent.click(v.getByRole('button', { name: 'Close debug panel' }));
  expect(onOpenChange).toHaveBeenCalledWith(false);
  // The owner has not changed `open`, so the panel stays open.
  expect(v.getByRole('region', { name: 'Chat debug' })).toBeTruthy();
  fireEvent.click(v.getByRole('button', { name: 'Dock left' }));
  expect(
    v.getByRole('region', { name: 'Chat debug' }).getAttribute('data-dock')
  ).toBe('left');
});

describe('A2UI tab', () => {
  const warning: A2uiReportFinding = {
    severity: 'warning',
    code: 'UNKNOWN_CHILD',
    text: 'Unknown child.',
    path: '/',
  };
  const error: A2uiReportFinding = {
    ...warning,
    severity: 'error',
    code: 'VALIDATION_FAILED',
    line: 2,
  };
  const report = (
    over: Partial<A2uiMessageReport> = {}
  ): A2uiMessageReport => ({
    key: 'k1',
    label: 'Message 1',
    status: 'checked',
    findings: [],
    omitted: 0,
    ...over,
  });
  const rejected = report({ findings: [error] });
  const tabNames = (v: ReturnType<typeof render>) =>
    v.getAllByRole('tab').map((tab) => tab.textContent);
  const selected = (v: ReturnType<typeof render>) =>
    v.getByRole('tab', { selected: true }).textContent;
  const outcomes = (v: ReturnType<typeof render>) =>
    Array.from(v.container.querySelectorAll('.tp-debug__a2ui-outcome')).map(
      (node) => node.textContent
    );

  it('offers the tab only while there is a report, and updates an open panel', () => {
    const v = render(<ChatDebug {...base} storageKey="a2ui" />);
    expect(tabNames(v)).toEqual(['State', 'Timeline']);
    act(() => a2uiMessageReports.write(rejected));
    expect(tabNames(v)).toEqual(['State', 'Timeline', 'A2UI · 1']);
    fireEvent.click(v.getByRole('tab', { name: 'A2UI · 1' }));
    expect(selected(v)).toBe('A2UI · 1');
    expect(v.getByRole('heading', { name: 'Message 1' })).toBeTruthy();
    expect(outcomes(v)).toEqual(['Not drawn']);
    const stored = localStorage.getItem('a2ui');
    expect(stored).toContain('"tab":"a2ui"');

    act(() => a2uiMessageReports.remove('k1'));
    expect(tabNames(v)).toEqual(['State', 'Timeline']);
    expect(selected(v)).toBe('State');
    expect(v.getByRole('heading', { name: 'Current state' })).toBeTruthy();
    expect(v.queryByRole('heading', { name: 'Message 1' })).toBeNull();
    expect(localStorage.getItem('a2ui')).toBe(stored);

    act(() => a2uiMessageReports.write(rejected));
    expect(selected(v)).toBe('A2UI · 1');
  });

  it('takes a report written by a later effect, and counts only reports with errors', () => {
    function Writer({ next }: { readonly next: A2uiMessageReport }) {
      useEffect(() => a2uiMessageReports.write(next), [next]);
      return null;
    }
    const element = (next: A2uiMessageReport) => (
      <>
        <ChatDebug {...base} />
        <Writer next={next} />
      </>
    );
    const v = render(element(report({ findings: [warning] })));
    expect(tabNames(v)).toEqual(['State', 'Timeline', 'A2UI']);
    fireEvent.click(v.getByRole('tab', { name: 'A2UI' }));
    expect(outcomes(v)).toEqual(['Drawn, 1 warning']);
    v.rerender(
      element(
        report({ key: 'k2', label: 'Message 2', findings: [error, error] })
      )
    );
    expect(tabNames(v)).toEqual(['State', 'Timeline', 'A2UI · 1']);
    expect(outcomes(v)).toEqual(['Not drawn', 'Drawn, 1 warning']);
  });

  it.each([
    ['without Decisions', undefined, ['State', 'Timeline', 'A2UI']],
    ['with Decisions', [], ['State', 'Timeline', 'Decisions', 'A2UI']],
  ] as const)(
    'puts the tab last and reaches every tab by keyboard, %s',
    (_, decisions, names) => {
      a2uiMessageReports.write(report());
      const v = render(<ChatDebug {...base} decisions={decisions} />);
      expect(tabNames(v)).toEqual(names);
      const press = (key: string) =>
        fireEvent.keyDown(document.activeElement!, { key });
      const focused = () => document.activeElement?.textContent;
      v.getByRole('tab', { name: 'State' }).focus();
      press('End');
      expect([focused(), selected(v)]).toEqual(['A2UI', 'A2UI']);
      press('Home');
      expect(focused()).toBe('State');
      for (const name of [...names.slice(1), 'State']) {
        press('ArrowRight');
        expect([focused(), selected(v)]).toEqual([name, name]);
      }
      for (const name of [...names].reverse()) {
        press('ArrowLeft');
        expect([focused(), selected(v)]).toEqual([name, name]);
      }
    }
  );

  it('server renders with reports on the record, and hydrates into the stored tab', async () => {
    a2uiMessageReports.write(rejected);
    const saved = JSON.stringify({ open: true, dock: 'right', tab: 'a2ui' });
    localStorage.setItem('a2ui', saved);
    const html = renderToString(<ChatDebug {...base} storageKey="a2ui" />);
    expect(html).not.toContain('A2UI');
    const container = document.createElement('div');
    document.body.append(container);
    container.innerHTML = html;
    const recovered = vi.fn();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(
        container,
        <ChatDebug {...base} storageKey="a2ui" />,
        { onRecoverableError: recovered }
      );
    });
    expect(container.textContent).toContain('Message 1');
    expect(recovered).not.toHaveBeenCalled();
    expect(localStorage.getItem('a2ui')).toBe(saved);
    await act(async () => root.unmount());
    container.remove();
  });
});
