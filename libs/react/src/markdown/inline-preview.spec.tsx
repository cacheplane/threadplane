import { requiredElement } from '../../test/required-element';
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMarkdown } from '@threadplane/content/markdown';
import { Markdown } from './markdown.js';
import { formatPublished } from '@threadplane/content/messages';
const snapshot = (generation = 'a') =>
  createMarkdown({
    generation,
    phase: 'complete',
    content: 'See [^a] [^missing] [outer [^a]](/outer)',
  }).getSnapshot();
const source = {
  id: 'a',
  index: 3,
  title: '<b>Literal</b>',
  snippet: '<img src=x>',
  url: '/safe',
};
function setup() {
  return render(
    <>
      <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
      <button>After</button>
    </>
  );
}
function mockHover(matches = true) {
  vi.stubGlobal('matchMedia', () => ({ matches }));
  // jsdom lacks PointerEvent; preserve pointerType for the touch guard.
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? '';
      }
    }
  );
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('inline previews', () => {
  it('shows only the source number on a labeled preview button', () => {
    const view = setup();
    const marker = view.getByRole('button', { name: 'Citation 3: <b>Literal</b>' });
    expect(marker.textContent).toBe('3');
  });
  it('stays inside the owning dialog and returns focus to its marker', () => {
    const v = render(
      <dialog open>
        <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
      </dialog>
    );
    const marker = v.getAllByRole('button')[0];
    fireEvent.click(marker);
    const close = within(requiredElement(v.container.querySelector('dialog'))).getByRole('button', {
      name: 'Close',
    });
    act(() => close.focus());
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(document.activeElement).toBe(marker);
    expect(marker.getAttribute('aria-expanded')).toBe('false');
  });
  it('adds a bounded local summary without a stylesheet and updates the same panel with Close still focused', () => {
    const initial = Object.freeze({
      ...source,
      sourceType: ' WEB ',
      url: 'https://www.example.com/raw',
      publishedAt: '2024-04-15T12:00:00Z',
      iconUrl: 'https://images.invalid/icon',
    });
    const current = snapshot();
    const v = render(
      <Markdown snapshot={current} citations={[initial]} citationPreview />
    );
    fireEvent.click(v.getAllByRole('button')[0]);
    const panel = v.getByRole('dialog');
    const close = within(panel).getByRole('button', { name: 'Close' });
    act(() => close.focus());
    const summary = panel.querySelector<HTMLElement>(
      '.tp-citation-source-summary'
    );
    expect(summary).not.toBeNull();
    expect(summary?.nextElementSibling).toBe(
      within(panel).getByRole('heading')
    );
    expect(
      summary?.querySelector('.tp-citation-source-summary__type')?.textContent
    ).toBe('Web');
    expect(
      summary?.querySelector('.tp-citation-source-summary__domain')?.textContent
    ).toBe('example.com');
    expect(
      summary?.querySelector('.tp-citation-source-summary__published')
        ?.textContent
    ).toBe(formatPublished(initial.publishedAt));
    expect(summary?.style.flexWrap).toBe('wrap');
    expect(summary?.style.minWidth).toBe('0px');
    expect(summary?.style.overflowWrap).toBe('anywhere');
    expect(summary?.style.color).toBe('inherit');
    const marker = summary?.querySelector<HTMLElement>(
      '.tp-citation-source-summary__visual'
    );
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
    expect(marker?.textContent).toBe('E');
    expect(marker?.style.inlineSize).toBe('1.5rem');
    expect(marker?.style.blockSize).toBe('1.5rem');
    expect(marker?.style.color).toBe('canvastext');
    expect(marker?.style.backgroundColor).toBe('canvas');
    expect(
      summary?.querySelector('button,a,input,[tabindex],img,image')
    ).toBeNull();
    expect(
      Array.from(panel.querySelectorAll('dd')).map((node) => node.textContent)
    ).toEqual([
      '3',
      initial.snippet,
      initial.sourceType,
      initial.publishedAt,
      initial.url,
    ]);
    const corrected = {
      ...initial,
      sourceType: ' custom_type ',
      url: 'ftp://blocked.invalid/raw',
      publishedAt: '2025-06-15T12:00:00Z',
    };
    v.rerender(
      <Markdown snapshot={current} citations={[corrected]} citationPreview />
    );
    expect(v.getByRole('dialog')).toBe(panel);
    expect(document.activeElement).toBe(close);
    expect(
      summary?.querySelector('.tp-citation-source-summary__type')?.textContent
    ).toBe('Custom type');
    expect(
      summary?.querySelector('.tp-citation-source-summary__domain')?.textContent
    ).toBe('blocked.invalid');
    expect(
      summary?.querySelector('.tp-citation-source-summary__published')
        ?.textContent
    ).toBe(formatPublished(corrected.publishedAt));
    const svg = summary?.querySelector('svg');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.style.inlineSize).toBe('1rem');
    expect(svg?.style.blockSize).toBe('1rem');
    expect(within(panel).queryByRole('link')).toBeNull();
    expect(within(panel).getByRole('heading').textContent).toBe(initial.title);
    expect(panel.textContent).toContain(initial.snippet);
    expect(panel.querySelector('img,image,b,script')).toBeNull();
  });
  it.each([
    {
      sourceType: undefined,
      url: undefined,
      publishedAt: undefined,
      type: null,
    },
    { sourceType: '   ', url: '', publishedAt: 'not a date', type: null },
    {
      sourceType: '<img src=x>',
      url: 'javascript:evil',
      publishedAt: 'bad',
      type: '<img src=x>',
    },
  ])(
    'omits unavailable summary values and preserves raw details: %j',
    ({ type, ...metadata }) => {
      const v = render(
        <Markdown
          snapshot={snapshot()}
          citations={[{ ...source, ...metadata }]}
          citationPreview
        />
      );
      fireEvent.click(v.getAllByRole('button')[0]);
      const panel = v.getByRole('dialog');
      const summary = panel.querySelector('.tp-citation-source-summary');
      expect(summary).not.toBeNull();
      expect(
        summary?.querySelector('.tp-citation-source-summary__type')
          ?.textContent ?? null
      ).toBe(type);
      expect(
        summary?.querySelector('.tp-citation-source-summary__domain')
      ).toBeNull();
      expect(
        summary?.querySelector('.tp-citation-source-summary__published')
      ).toBeNull();
      expect(summary?.querySelector('svg')).not.toBeNull();
      expect(panel.querySelector('img,image,script')).toBeNull();
      expect(within(panel).queryByRole('link')).toBeNull();
      if (metadata.sourceType !== undefined)
        expect(
          Array.from(panel.querySelectorAll('dd')).map(
            (node) => node.textContent
          )
        ).toContain(metadata.sourceType);
    }
  );
  it('opts in resolved markers, renders literal metadata and safe navigation in a body portal', () => {
    const v = setup();
    const trigger = v.getAllByRole('button', {
      name: 'Citation 3: <b>Literal</b>',
    })[0];
    expect(trigger.classList.contains('tp-markdown__citation-trigger')).toBe(true);
    fireEvent.click(trigger);
    const dialog = v.getByRole('dialog', { name: 'Source 3' });
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.querySelector('img,b')).toBeNull();
    expect(
      v.getByRole('link', { name: 'Open source' }).getAttribute('href')
    ).toBe('/safe');
    expect(v.getByLabelText('Unresolved citation missing').textContent).toBe(
      '[^missing]'
    );
    expect(v.container.querySelector('a button')).toBeNull();
  });
  it('opens on focus, bridges Tab without trapping, and suppresses reopening after explicit dismissal', () => {
    const v = setup();
    const trigger = v.getAllByRole('button', {
      name: 'Citation 3: <b>Literal</b>',
    })[0];
    act(() => trigger.focus());
    expect(v.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(trigger, { key: 'Tab' });
    const close = v.getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: 'Tab' });
    fireEvent.click(close);
    expect(document.activeElement).toBe(trigger);
    expect(v.queryByRole('dialog')).toBeNull();
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'Tab' });
    act(() => v.getByRole('link', { name: 'Open source' }).focus());
    fireEvent.keyDown(v.getByRole('link', { name: 'Open source' }), {
      key: 'Tab',
    });
    expect(v.queryByRole('dialog')).toBeNull();
    expect(document.activeElement?.getAttribute('href')).toBe('/outer');
  });
  it('dismisses a hover-only preview before the parent handles Escape', () => {
    vi.useFakeTimers();
    mockHover();
    const parent = vi.fn();
    const v = render(
      <div onKeyDown={parent}>
        <input />
        <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
      </div>
    );
    const input = v.getByRole('textbox');
    act(() => input.focus());
    fireEvent.pointerEnter(v.getAllByRole('button')[0], { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(120));
    expect(v.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(v.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(parent).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(parent).toHaveBeenCalledOnce();
  });

  it('delays fine pointer hover, transfers into card, and never closes while focus is owned', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const v = setup();
    const trigger = v.getAllByRole('button', {
      name: 'Citation 3: <b>Literal</b>',
    })[0];
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(119));
    expect(v.queryByRole('dialog')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    const panel = v.getByRole('dialog');
    fireEvent.pointerLeave(trigger);
    fireEvent.pointerEnter(panel);
    act(() => vi.advanceTimersByTime(200));
    expect(v.getByRole('dialog')).toBeTruthy();
    act(() => trigger.focus());
    fireEvent.pointerLeave(panel);
    act(() => vi.advanceTimersByTime(201));
    expect(v.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(v.queryByRole('dialog')).toBeNull();
  });
  it('retires timers on generation change and removes unsafe links while updating same-ID metadata', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const v = setup();
    const trigger = v.getAllByRole('button', {
      name: 'Citation 3: <b>Literal</b>',
    })[0];
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    v.rerender(
      <Markdown snapshot={snapshot('b')} citations={[source]} citationPreview />
    );
    act(() => vi.advanceTimersByTime(500));
    expect(v.queryByRole('dialog')).toBeNull();
    fireEvent.click(v.getAllByRole('button')[0]);
    v.rerender(
      <Markdown
        snapshot={snapshot('b')}
        citations={[{ ...source, url: 'javascript:evil', title: 'Updated' }]}
        citationPreview
      />
    );
    expect(v.getByRole('dialog').textContent).toContain('Updated');
    expect(v.queryByRole('link', { name: 'Open source' })).toBeNull();
    v.rerender(<Markdown snapshot={snapshot('b')} citationPreview />);
    expect(v.queryByRole('dialog')).toBeNull();
  });
  it.each(['Escape', 'Close'])(
    'keeps %s dismissal through stationary boundary events until fresh pointer movement',
    (dismissal) => {
      vi.useFakeTimers();
      mockHover();
      const v = setup();
      const trigger = v.getAllByRole('button')[0];
      act(() => trigger.focus());
      const close = v.getByRole('button', { name: 'Close' });
      act(() => close.focus());
      if (dismissal === 'Escape') fireEvent.keyDown(close, { key: 'Escape' });
      else fireEvent.click(close);
      expect(document.activeElement).toBe(trigger);
      expect(v.queryByRole('dialog')).toBeNull();
      // A stationary pointer can cross boundaries as the portal changes layout.
      for (let i = 0; i < 3; i++) {
        fireEvent.pointerLeave(trigger, { pointerType: 'mouse' });
        fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
        act(() => vi.advanceTimersByTime(150));
        expect(v.queryByRole('dialog')).toBeNull();
      }
      fireEvent.focus(trigger);
      expect(v.queryByRole('dialog')).toBeNull();
      fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
      act(() => vi.advanceTimersByTime(60));
      fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
      act(() => vi.advanceTimersByTime(59));
      fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
      expect(v.queryByRole('dialog')).toBeNull();
      act(() => vi.advanceTimersByTime(1));
      expect(v.getByRole('dialog')).toBeTruthy();
    }
  );
  it.each([
    'departure',
    'blur',
    'hidden',
    'outside pointer',
    'generation',
    'unmount',
  ])(
    'cancels movement reopening on %s and allows a later fresh hover',
    (retirement) => {
      vi.useFakeTimers();
      mockHover();
      const v = setup();
      const trigger = v.getAllByRole('button')[0];
      act(() => trigger.focus());
      fireEvent.keyDown(trigger, { key: 'Escape' });
      fireEvent.pointerMove(trigger, { pointerType: 'mouse' });
      act(() => vi.advanceTimersByTime(60));
      expect(vi.getTimerCount()).toBe(1);
      if (retirement === 'departure') fireEvent.pointerLeave(trigger);
      else if (retirement === 'blur') fireEvent(window, new Event('blur'));
      else if (retirement === 'hidden') {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        fireEvent(document, new Event('visibilitychange'));
        vi.restoreAllMocks();
      } else if (retirement === 'outside pointer')
        fireEvent.pointerDown(document.body);
      else if (retirement === 'generation')
        v.rerender(
          <Markdown
            snapshot={snapshot('b')}
            citations={[source]}
            citationPreview
          />
        );
      else v.unmount();
      if (retirement === 'unmount') expect(vi.getTimerCount()).toBe(0);
      act(() => vi.advanceTimersByTime(500));
      expect(v.queryByRole('dialog')).toBeNull();
      if (retirement !== 'unmount') {
        const current = v.getAllByRole('button')[0];
        fireEvent.pointerEnter(current, { pointerType: 'mouse' });
        fireEvent.pointerMove(current, { pointerType: 'mouse' });
        act(() => vi.advanceTimersByTime(120));
        expect(v.getByRole('dialog')).toBeTruthy();
      }
    }
  );
  it.each(['click', 'Enter', ' '])(
    'allows immediate explicit %s activation after dismissal',
    (activation) => {
      vi.useFakeTimers();
      const v = setup();
      const trigger = v.getAllByRole('button')[0];
      act(() => trigger.focus());
      fireEvent.keyDown(trigger, { key: 'Escape' });
      if (activation !== 'click') {
        expect(fireEvent.keyDown(trigger, { key: activation })).toBe(true);
        expect(fireEvent.keyUp(trigger, { key: activation })).toBe(true);
      }
      // Native button activation supplies click after the permitted key events.
      fireEvent.click(trigger);
      expect(v.getByRole('dialog')).toBeTruthy();
    }
  );
  it.each([
    { pointerType: 'touch', matches: true },
    { pointerType: 'mouse', matches: false },
  ])('keeps dismissed movement inert for %j', ({ pointerType, matches }) => {
    vi.useFakeTimers();
    mockHover(matches);
    const v = setup();
    const trigger = v.getAllByRole('button')[0];
    act(() => trigger.focus());
    fireEvent.keyDown(trigger, { key: 'Escape' });
    fireEvent.pointerEnter(trigger, { pointerType });
    fireEvent.pointerMove(trigger, { pointerType });
    act(() => vi.advanceTimersByTime(500));
    expect(v.queryByRole('dialog')).toBeNull();
  });
});

it('keeps touch hover inert, contains modified keyboard activation, and dismisses outside without stealing focus', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const v = setup();
  const trigger = v.getAllByRole('button', {
    name: 'Citation 3: <b>Literal</b>',
  })[0];
  fireEvent.pointerEnter(trigger, { pointerType: 'touch' });
  act(() => vi.advanceTimersByTime(500));
  expect(v.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(trigger, { key: 'Enter', ctrlKey: true });
  expect(v.queryByRole('dialog')).toBeNull();
  fireEvent.click(trigger);
  const after = v.getByRole('button', { name: 'After' });
  fireEvent.pointerDown(after);
  act(() => after.focus());
  expect(v.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(after);
});
it('cancels queued hover on hidden document and on real focus departure', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const v = setup();
  const trigger = v.getAllByRole('button', {
    name: 'Citation 3: <b>Literal</b>',
  })[0];
  fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
  act(() => v.getByRole('button', { name: 'After' }).focus());
  act(() => vi.advanceTimersByTime(500));
  expect(v.queryByRole('dialog')).toBeNull();
  fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
  fireEvent(window, new Event('blur'));
  act(() => vi.advanceTimersByTime(500));
  expect(v.queryByRole('dialog')).toBeNull();
});
it('keeps the default link and prevents interactive nested citations even with opt-in', () => {
  const v = render(<Markdown snapshot={snapshot()} citations={[source]} />);
  expect(v.queryByRole('button')).toBeNull();
  expect(v.getAllByRole('link')).toHaveLength(2);
  v.rerender(
    <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
  );
  expect(v.getAllByRole('button')).toHaveLength(1);
  expect(v.container.querySelector('a sup')?.textContent).toBe('[3]');
});
it('carries inherited typography and source theme into its owner-document portal', () => {
  const v = render(
    <div
      style={
        {
          fontFamily: 'monospace',
          '--ds-surface': 'rgb(1, 2, 3)',
        } as React.CSSProperties
      }
    >
      <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
    </div>
  );
  const trigger = v.getAllByRole('button')[0];
  trigger.style.fontFamily = 'monospace';
  trigger.style.color = 'rgb(255, 255, 255)';
  trigger.style.setProperty('--tp-chat-text', 'rgb(245, 245, 245)');
  trigger.style.setProperty('--ds-surface', 'rgb(1, 2, 3)');
  fireEvent.click(trigger);
  expect(v.getByRole('dialog').style.fontFamily).toBe(
    getComputedStyle(trigger).fontFamily
  );
  expect(v.getByRole('dialog').style.background).toBe('rgb(1, 2, 3)');
  expect(v.getByRole('dialog').style.color).toBe('rgb(245, 245, 245)');
});
it('contains card keyup and rejects a composing or repeated Space release', () => {
  const keyup = vi.fn();
  const v = render(
    <div onKeyUp={keyup}>
      <Markdown snapshot={snapshot()} citations={[source]} citationPreview />
    </div>
  );
  fireEvent.click(v.getAllByRole('button')[0]);
  const close = v.getByRole('button', { name: 'Close' });
  fireEvent.keyDown(close, { key: ' ', isComposing: true });
  expect(fireEvent.keyUp(close, { key: ' ' })).toBe(false);
  expect(keyup).not.toHaveBeenCalled();
  expect(v.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(close, { key: 'Enter', repeat: true });
  expect(v.getByRole('dialog')).toBeTruthy();
});
it('skips hidden ancestor and inert controls when resuming logical page focus', () => {
  const v = render(
    <>
      <Markdown
        snapshot={createMarkdown({
          generation: 'a',
          phase: 'complete',
          content: '[^a]',
        }).getSnapshot()}
        citations={[source]}
        citationPreview
      />
      <div style={{ display: 'none' }}>
        <button>Hidden</button>
      </div>
      <div inert>
        <button>Inert</button>
      </div>
      <button>Next</button>
    </>
  );
  fireEvent.click(
    v.getAllByRole('button', { name: 'Citation 3: <b>Literal</b>' })[0]
  );
  const link = v.getByRole('link', { name: 'Open source' });
  act(() => link.focus());
  fireEvent.keyDown(link, { key: 'Tab' });
  expect(document.activeElement?.textContent).toBe('Next');
});
it('dismisses when card focus leaves to the document body', () => {
  const v = setup();
  fireEvent.click(v.getAllByRole('button')[0]);
  const close = v.getByRole('button', { name: 'Close' });
  act(() => close.focus());
  act(() => close.blur());
  expect(v.queryByRole('dialog')).toBeNull();
});
it('resumes native tab order through editable page controls after positive tab stops', () => {
  const v = render(
    <>
      <Markdown
        snapshot={createMarkdown({
          generation: 'a',
          phase: 'complete',
          content: '[^a]',
        }).getSnapshot()}
        citations={[source]}
        citationPreview
      />
      <button tabIndex={1}>Earlier tab stop</button>
      <div contentEditable suppressContentEditableWarning>
        Editor
      </div>
      <button>Next</button>
    </>
  );
  fireEvent.click(
    v.getAllByRole('button', { name: 'Citation 3: <b>Literal</b>' })[0]
  );
  const link = v.getByRole('link', { name: 'Open source' });
  act(() => link.focus());
  fireEvent.keyDown(link, { key: 'Tab' });
  expect(document.activeElement?.textContent).toBe('Editor');
});
it('skips concealed details controls and resumes at the next summary', () => {
  const v = render(
    <>
      <Markdown
        snapshot={createMarkdown({
          generation: 'a',
          phase: 'complete',
          content: '[^a]',
        }).getSnapshot()}
        citations={[source]}
        citationPreview
      />
      <details>
        <summary tabIndex={-1}>Skipped summary</summary>
        <button>Concealed</button>
      </details>
      <details>
        <summary>Next disclosure</summary>
        <button>Concealed next</button>
      </details>
    </>
  );
  fireEvent.click(
    v.getAllByRole('button', { name: 'Citation 3: <b>Literal</b>' })[0]
  );
  const link = v.getByRole('link', { name: 'Open source' });
  act(() => link.focus());
  fireEvent.keyDown(link, { key: 'Tab' });
  expect(document.activeElement?.textContent).toBe('Next disclosure');
});
it('keeps long previews beside the marker with room to interact outside', () => {
  const viewport = {
    width: 1280,
    height: 900,
    offsetLeft: 0,
    offsetTop: 0,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('visualViewport', viewport);
  const v = setup();
  const trigger = v.getAllByRole('button')[0];
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(650, 160, 30, 20)
  );
  fireEvent.click(trigger);
  const card = v.getByRole('dialog');
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(8, 8, 360, 884)
  );
  fireEvent.scroll(window);
  expect(card.style.top).toBe('186px');
  expect(card.style.maxHeight).toBe('360px');
  expect(card.style.overflow).toBe('auto');
  viewport.height = 340;
  fireEvent.resize(window);
  expect(card.style.top).toBe('186px');
  expect(card.style.maxHeight).toBe('146px');
  viewport.offsetTop = 100;
  viewport.height = 140;
  fireEvent.resize(window);
  expect(card.style.maxHeight).toBe('80px');
});
it('constrains card dimensions to the offset visual viewport', () => {
  vi.stubGlobal('visualViewport', {
    width: 180,
    height: 150,
    offsetLeft: 20,
    offsetTop: 30,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const v = setup();
  fireEvent.click(v.getAllByRole('button')[0]);
  const card = v.getByRole('dialog');
  expect(card.style.maxWidth).toBe('164px');
  expect(card.style.maxHeight).toBe('134px');
  expect(Number.parseFloat(card.style.left)).toBeGreaterThanOrEqual(28);
  expect(Number.parseFloat(card.style.top)).toBeGreaterThanOrEqual(38);
});
it('opens on first focus after an outside pointer while no preview is open', () => {
  const v = setup();
  fireEvent.pointerDown(document.body);
  const trigger = v.getAllByRole('button', {
    name: 'Citation 3: <b>Literal</b>',
  })[0];
  act(() => trigger.focus());
  expect(v.getByRole('dialog', { name: 'Source 3' })).toBeTruthy();
});
it('requires literal true to opt in from JavaScript callers', () => {
  const v = render(
    <Markdown
      snapshot={snapshot()}
      citations={[source]}
      citationPreview={'yes' as unknown as boolean}
    />
  );
  expect(v.queryByRole('button')).toBeNull();
  expect(v.getAllByRole('link')).toHaveLength(2);
});
it('carries a scoped dark chat surface and color scheme into the portal without design-system tokens', () => {
  const v = setup();
  const trigger = v.getAllByRole('button')[0];
  trigger.style.colorScheme = 'dark';
  trigger.style.setProperty('--tp-chat-surface', 'rgb(28, 28, 28)');
  trigger.style.setProperty('--tp-chat-text', 'rgb(245, 245, 245)');
  fireEvent.click(trigger);
  const card = v.getByRole('dialog');
  expect(card.style.background).toBe('rgb(28, 28, 28)');
  expect(card.style.colorScheme).toBe('dark');
});
