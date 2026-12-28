import type { signal } from '@angular/core';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, NavigationEnd } from '@angular/router';
import { provideAgent, provideThreadDirectory } from '@threadplane/angular';
import { AnswerUiBlockComponent } from '@threadplane/answer-ui/angular';
import * as renderer from '@threadplane/answer-ui/angular/chat';
import { panelTrajectories } from '@threadplane-internal/answer-ui-demo/panel-trajectory';
import type { ThreadEntry } from '@threadplane/core';
import {
  createSession,
  FakeStreamTransport,
  type AgentTransport,
} from '@threadplane/langgraph';
import {
  DemoShell,
  shouldSyncCheckpoint,
  extractItinerary,
  isConflict,
  withRerunPreference,
  withSubmitState,
} from './demo-shell.component';
import type { DemoAgent, DemoState } from './agent-ref';
import { DEMO_AGENT_REF, type DemoSession } from './agent-ref';
import type { DemoThreadDirectory } from './demo-threads';
import { ItineraryStore, type ItineraryStop } from '../itinerary-store';
import { answerUiSettings } from '../answer-ui';
import { EmbedMode } from '../modes/embed-mode.component';
import * as sessions from './demo-session';

/**
 * What the backend answers when the shell validates a thread id from the URL.
 * Null (no such thread) unless a spec says the thread exists.
 */
const readThread = vi.fn<(threadId: string) => Promise<ThreadEntry | null>>(async () => null);
beforeEach(() => readThread.mockReset().mockResolvedValue(null));

/**
 * An empty in-memory thread directory: every command succeeds and changes
 * nothing. One thread is read through `get`, as the LangGraph directory does.
 */
function createDirectoryFake(): DemoThreadDirectory {
  const snapshot = { threads: [], archived: [], status: 'idle' as const };
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    refresh: async () => undefined,
    get: (threadId) => readThread(threadId),
    pinnedOrderOf: () => undefined,
    create: async () => ({ id: 'new-thread' }),
    rename: async () => undefined,
    remove: async () => undefined,
    setArchived: async () => undefined,
    setPinned: async () => undefined,
    reorderPinned: async () => undefined,
    setProject: async () => undefined,
    dispose: () => undefined,
  };
}

const threadsAdapterProvider = provideThreadDirectory<DemoThreadDirectory>({
  createDirectory: createDirectoryFake,
});

describe('Angular chat — panel width across turns', () => {
  afterEach(() => vi.restoreAllMocks());

  panelTrajectories(async (inner, loadRuntime) => {
    const { answerUi } = renderer;
    vi.spyOn(renderer, 'answerUi').mockImplementation((options) =>
      answerUi({ ...options, options: { ...options?.options, loadRuntime } }),
    );
    vi.spyOn(sessions, 'createDemoSession').mockReturnValue(inner as DemoSession);
    const { component } = answerUi();
    TestBed.configureTestingModule({
      imports: [component],
      providers: [threadsAdapterProvider, ItineraryStore, provideRouter([])],
    });
    TestBed.overrideComponent(DemoShell, {
      set: { imports: [EmbedMode], template: '<embed-mode />' },
    });
    // Make the package's deferred component available to the TestBed compiler.
    TestBed.overrideComponent(component, {
      add: { imports: [AnswerUiBlockComponent] },
    });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(DemoShell);
    const shell = fixture.componentInstance;
    shell.genUiMode.set('answer-ui');
    fixture.detectChanges();
    await fixture.whenStable();
    return {
      async submit(message) {
        await shell.agent.submit(message);
        await fixture.whenStable();
      },
      async edit(id, message) {
        await shell.agent.edit?.(id, message);
        await fixture.whenStable();
      },
    };
  });
});

describe('DemoShell — approval decisions', () => {
  afterEach(() => vi.restoreAllMocks());

  function decisionShell() {
    const resume = vi.fn().mockResolvedValue('success');
    const shell = Object.create(DemoShell.prototype) as DemoShell;
    Object.defineProperty(shell, 'agent', {
      value: {
        interrupts: () => [{ id: 'pause-1', value: { reason: 'Review this plan' } }],
        resume,
      },
    });
    return { shell, resume };
  }

  it.each([
    ['accept', 'approved'],
    ['ignore', 'denied'],
    ['edit', 'Use a smaller scope'],
    ['respond', 'Please keep the latest backup'],
  ] as const)('answers the pending interrupt with the %s decision on the existing session', async (action, value) => {
    const { shell, resume } = decisionShell();
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(value);
    await shell.onInterruptAction(action);
    expect(resume).toHaveBeenCalledExactlyOnceWith([
      { interruptId: 'pause-1', status: 'resolved', value },
    ]);
    expect(prompt).toHaveBeenCalledTimes(action === 'edit' || action === 'respond' ? 1 : 0);
  });

  it.each(['edit', 'respond'] as const)('keeps the interrupt pending when %s is cancelled', async action => {
    const { shell, resume } = decisionShell();
    vi.spyOn(window, 'prompt').mockReturnValue(null);
    await shell.onInterruptAction(action);
    expect(resume).not.toHaveBeenCalled();
  });

  it('answers nothing when no interrupt is pending', async () => {
    const resume = vi.fn();
    const shell = Object.create(DemoShell.prototype) as DemoShell;
    Object.defineProperty(shell, 'agent', { value: { interrupts: () => [], resume } });
    await shell.onInterruptAction('accept');
    expect(resume).not.toHaveBeenCalled();
  });
});

describe('DemoShell — mode signal', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: 'popup', component: DemoShell },
          { path: 'sidebar', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('fits the visible keyboard viewport and preserves the Safari pan offset', () => {
    const previous = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const viewport = Object.assign(new EventTarget(), { height: 714, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    try {
      const fixture = TestBed.createComponent(DemoShell);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      viewport.height = 377;
      viewport.offsetTop = 307;
      viewport.dispatchEvent(new Event('resize'));
      expect(host.style.getPropertyValue('--demo-viewport-height')).toBe('377px');
      expect(host.style.getPropertyValue('--demo-viewport-top')).toBe('307px');
      fixture.destroy();
      viewport.height = 714;
      viewport.dispatchEvent(new Event('resize'));
      expect(host.style.getPropertyValue('--demo-viewport-height')).toBe('377px');
    } finally {
      if (previous) Object.defineProperty(window, 'visualViewport', previous);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });

  it('defaults to "embed" when URL is /', async () => {
    const fixture = TestBed.createComponent(DemoShell);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as { mode: () => string };
    expect(cmp.mode()).toBe('embed');
  });

  it('resolves "popup" when navigating to /popup', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/popup');
    const fixture = TestBed.createComponent(DemoShell);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as { mode: () => string };
    expect(cmp.mode()).toBe('popup');
  });

  it('falls back to "embed" for unknown segments', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/bogus');
    const fixture = TestBed.createComponent(DemoShell);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as { mode: () => string };
    expect(cmp.mode()).toBe('embed');
  });
});

describe('DemoShell — toolbar layout', () => {
  it('shows five recent active conversations and searches archived titles too', () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({
      id: String(i), title: 'Trip ' + i, pinned: false, archived: i === 6,
      projectId: null, updatedAt: i,
    }));
    const snapshot = { threads: rows.slice(0, 6), archived: rows.slice(6), status: 'idle' as const };
    const directory = provideThreadDirectory<DemoThreadDirectory>({
      createDirectory: () => ({ ...createDirectoryFake(), getSnapshot: () => snapshot }),
    });
    TestBed.configureTestingModule({
      providers: [directory, ItineraryStore, provideRouter([])],
    });
    const shell = TestBed.createComponent(DemoShell).componentInstance as unknown as {
      searchQuery: ReturnType<typeof signal<string>>;
      searchResults: () => { id: string; archived?: boolean }[];
    };
    expect(shell.searchResults().map(row => row.id)).toEqual(['5', '4', '3', '2', '1']);
    shell.searchQuery.set(' TRIP 6 ');
    expect(shell.searchResults()).toMatchObject([{ id: '6', archived: true }]);
  });

  it('limits modal semantics to the active drawer or search and clears drawer state on desktop', () => {
    const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
    TestBed.configureTestingModule({
      providers: [threadsAdapterProvider, ItineraryStore, provideRouter([])],
    });
    const fixture = TestBed.createComponent(DemoShell);
    const component = fixture.componentInstance as unknown as {
      drawerOpen: ReturnType<typeof signal<boolean>>;
      paletteOpen: ReturnType<typeof signal<boolean>>;
    };
    try {
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const drawer = host.querySelector('chat-sidenav');
      const toolbar = host.querySelector('.demo-shell__toolbar');
      const launcher = host.querySelector('.demo-shell__hamburger');
      if (!drawer || !toolbar || !launcher) throw new Error('Demo navigation is missing');
      expect(drawer.hasAttribute('inert')).toBe(true);
      expect(drawer.hasAttribute('aria-modal')).toBe(false);
      expect(toolbar.hasAttribute('inert')).toBe(false);
      component.drawerOpen.set(true);
      fixture.detectChanges();
      expect(host.querySelector('.demo-shell__hamburger')).toBe(launcher);
      expect(drawer.getAttribute('role')).toBe('dialog');
      expect(drawer.getAttribute('aria-modal')).toBe('true');
      expect(drawer.hasAttribute('inert')).toBe(false);
      expect(toolbar.hasAttribute('inert')).toBe(true);
      component.paletteOpen.set(true);
      fixture.detectChanges();
      expect(drawer.hasAttribute('inert')).toBe(true);
      expect(drawer.hasAttribute('aria-modal')).toBe(false);
      expect(toolbar.hasAttribute('inert')).toBe(true);
      component.paletteOpen.set(false);
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(component.drawerOpen()).toBe(false);
      expect(drawer.getAttribute('data-mode')).toBe('expanded');
      expect(drawer.hasAttribute('inert')).toBe(false);
      expect(drawer.hasAttribute('aria-modal')).toBe(false);
      expect(toolbar.hasAttribute('inert')).toBe(false);
    } finally {
      fixture.destroy();
      if (width) Object.defineProperty(window, 'innerWidth', width);
    }
  });

  it('preserves toolbar selectors and their values across viewport changes', () => {
    TestBed.configureTestingModule({
      providers: [threadsAdapterProvider, ItineraryStore, provideRouter([])],
    });
    const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const fixture = TestBed.createComponent(DemoShell);
    try {
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const toolbar = host.querySelector<HTMLElement>('.demo-shell__toolbar');
      if (!toolbar) throw new Error('Demo toolbar did not render');
      const selectors = Array.from(toolbar.querySelectorAll('chat-select'));
      const values = selectors.map(select => select.textContent);
      expect(selectors).toHaveLength(4);
      for (const viewportWidth of [320, 1200]) {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: viewportWidth });
        window.dispatchEvent(new Event('resize'));
        fixture.detectChanges();
        expect(Array.from(toolbar.querySelectorAll('chat-select'))).toEqual(selectors);
        expect(selectors.map(select => select.textContent)).toEqual(values);
      }
    } finally {
      fixture.destroy();
      if (width) Object.defineProperty(window, 'innerWidth', width);
    }
  });

  it('publishes the rendered toolbar height, tracks wrapping, and disconnects on destroy', async () => {
    TestBed.configureTestingModule({
      providers: [threadsAdapterProvider, ItineraryStore, provideRouter([])],
    });
    let height = 137;
    const measure = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { height: this.classList.contains('demo-shell__toolbar') ? height : 0 } as DOMRect;
    });
    const observers: { callback: ResizeObserverCallback; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
      constructor(callback: ResizeObserverCallback) { observers.push({ callback, observe: this.observe, disconnect: this.disconnect }); }
    });
    try {
      const fixture = TestBed.createComponent(DemoShell);
      fixture.detectChanges();
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      const shell = host.querySelector<HTMLElement>('.demo-shell');
      const toolbar = host.querySelector<HTMLElement>('.demo-shell__toolbar');
      if (!shell || !toolbar) throw new Error('Demo toolbar did not render');
      expect(shell.style.getPropertyValue('--demo-toolbar-height')).toBe('137px');
      const observer = observers.find(item => item.observe.mock.calls.some(([element]) => element === toolbar));
      if (!observer) throw new Error('Demo toolbar has no resize observer');
      height = 201;
      observer.callback([], {} as ResizeObserver);
      expect(shell.style.getPropertyValue('--demo-toolbar-height')).toBe('201px');
      fixture.destroy();
      expect(observer.disconnect).toHaveBeenCalledOnce();
    } finally {
      measure.mockRestore();
      vi.unstubAllGlobals();
    }
  });

});

describe('DemoShell — toolbar dropdowns use chat-select', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('renders the four toolbar fields with <chat-select>, not native <select>', () => {
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const fields = fx.nativeElement.querySelectorAll('.demo-shell__field');
    expect(fields.length).toBe(4);
    for (const field of Array.from(fields) as HTMLElement[]) {
      expect(field.querySelector('chat-select')).toBeTruthy();
      expect(field.querySelector('select')).toBeNull();
    }
  });
});

describe('DemoShell — URL thread sync', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: 'embed/:threadId', component: DemoShell },
          { path: 'popup', component: DemoShell },
          { path: 'popup/:threadId', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('does not clear an agent-created thread id while URL navigation is still pending', () => {
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { (): string | null; set(value: string | null): void };
    };

    expect(cmp.threadIdSignal()).toBeNull();
    cmp.threadIdSignal.set('thread-created-by-agent');
    fx.detectChanges();

    expect(cmp.threadIdSignal()).toBe('thread-created-by-agent');
  });

  it('does not write the active thread id to localStorage (URL is the source of truth)', () => {
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { set(value: string | null): void };
    };

    cmp.threadIdSignal.set('thread-created-by-agent');
    fx.detectChanges();

    const raw = localStorage.getItem('threadplane-chat-demo:palette');
    const stored = raw ? JSON.parse(raw) : {};
    expect(stored.threadId).toBeUndefined();
  });

  it('ignores any legacy persisted threadId — bare mode URLs start fresh', async () => {
    localStorage.setItem(
      'threadplane-chat-demo:palette',
      JSON.stringify({ threadId: 'legacy-persisted-thread' }),
    );
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/popup');

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { (): string | null };
    };
    expect(cmp.threadIdSignal()).toBeNull();
  });

  it('hydrates the active thread id from /<mode>/<threadId> URLs', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed/url-thread');

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { (): string | null };
    };
    expect(cmp.threadIdSignal()).toBe('url-thread');
  });

  it('does not re-navigate when hydrating from URL (no nav-loop)', async () => {
    // Regression guard for the URL↔signal sync invariant that every PR
    // in the routing chain (#500/#504/#514/#518/#527) was dancing
    // around: when the URL→signal effect hydrates `threadIdSignal`
    // from `/embed/<id>`, the subsequent signal→URL effect must see
    // signal === urlId and short-circuit (compare-and-set guard).
    // Without that guard we'd loop: URL → signal → router.navigate →
    // URL again, observable as extra NavigationEnd events.
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed/no-loop-thread');

    // Subscribe BEFORE createComponent so we capture any NavigationEnd
    // events the component's effects might emit. The initial nav above
    // already fired before we subscribed, so it doesn't count.
    const navEnds: string[] = [];
    const sub = router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) navEnds.push(e.urlAfterRedirects);
    });

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    sub.unsubscribe();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { (): string | null };
    };
    expect(cmp.threadIdSignal()).toBe('no-loop-thread');
    // Zero NavigationEnd events — the signal→URL effect short-circuited
    // because signal already matched urlState (compare-and-set guard).
    expect(navEnds).toEqual([]);
  });
});

describe('DemoShell — URL knob hydration', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: 'embed/:threadId', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('hydrates knob signals from URL query params', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?model=gpt-6-luna&effort=high&theme=material-dark');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      model: () => string;
      effort: () => string;
      theme: () => string;
    };
    expect(cmp.model()).toBe('gpt-6-luna');
    expect(cmp.effort()).toBe('high');
    expect(cmp.theme()).toBe('material-dark');
  });

  it('ignores URL knob values the pickers no longer offer', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?model=gpt-5-nano&effort=minimal&genui=gone&theme=retired');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      model: () => string;
      effort: () => string;
      genUiMode: () => string;
      theme: () => string;
    };
    expect(cmp.model()).toBe('gpt-6.2-sol');
    expect(cmp.effort()).toBe('default');
    expect(cmp.genUiMode()).not.toBe('gone');
    expect(cmp.theme()).not.toBe('retired');
  });

  it('offers Answer UI beside A2UI and json-render, and hydrates it from the URL', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?genui=answer-ui');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      genUiMode: () => string;
      genUiOptions: () => readonly { value: string; label: string }[];
    };
    expect(cmp.genUiOptions().map((option) => option.value)).toEqual(['a2ui', 'json-render', 'answer-ui']);
    expect(cmp.genUiMode()).toBe('answer-ui');
  });

  it('does NOT write to localStorage when hydrating from URL (ephemeral semantics)', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?theme=material-dark');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const raw = localStorage.getItem('threadplane-chat-demo:palette');
    const stored = raw ? JSON.parse(raw) : {};
    expect(stored.theme).toBeUndefined();
  });

  it.each([
    ['theme=default-light', 'default-light', 'light'],
    ['theme=default-dark', 'default-dark', 'dark'],
    ['color=light', 'default-light', 'light'],
    ['theme=default-light&color=dark', 'default-dark', 'dark'],
    ['theme=material-light', 'material-light', 'dark'],
  ])('pairs URL %s without persisting either theme or scheme', async (query, theme, scheme) => {
    const stored = JSON.stringify({ theme: 'default-dark', colorScheme: 'dark', model: 'gpt-6-luna' });
    localStorage.setItem('threadplane-chat-demo:palette', stored);
    await TestBed.inject(Router).navigateByUrl(`/embed?${query}`);
    const fixture = TestBed.createComponent(DemoShell);
    fixture.detectChanges();
    expect(fixture.componentInstance.theme()).toBe(theme);
    expect(fixture.componentInstance.colorScheme()).toBe(scheme);
    expect(localStorage.getItem('threadplane-chat-demo:palette')).toBe(stored);
  });

  it('drops default knob values from URL on change-to-default', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?model=gpt-6-luna');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      onModelChange(v: string): void;
    };
    cmp.onModelChange('gpt-6.2-sol'); // default
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(router.url).not.toContain('model=');
  });

  it('writes non-default knob values to URL on change', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      onModelChange(v: string): void;
    };
    cmp.onModelChange('gpt-6-luna');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(router.url).toContain('model=gpt-6-luna');
  });

  it('user knob action persists to localStorage (regression guard)', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      onThemeChange(v: string): void;
    };
    cmp.onThemeChange('material-dark');
    const raw = localStorage.getItem('threadplane-chat-demo:palette');
    const stored = raw ? JSON.parse(raw) : {};
    expect(stored.theme).toBe('material-dark');
  });

  it('preserves query params on mode change', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?model=gpt-6-luna');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      onModeChange(next: string): void;
    };
    cmp.onModeChange('popup');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(router.url).toContain('model=gpt-6-luna');
  });

  it('preserves query params on thread switch (signal→URL effect)', async () => {
    // The destination exists; otherwise validation correctly redirects to /embed.
    readThread.mockResolvedValue({
      id: 'xyz123', title: 'Existing thread', pinned: false, archived: false, projectId: null,
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed?model=gpt-6-luna');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      threadIdSignal: { set(v: string | null): void };
    };
    cmp.threadIdSignal.set('xyz123');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(router.url).toContain('/embed/xyz123');
    expect(router.url).toContain('model=gpt-6-luna');
  });
});

describe('DemoShell — App mode routing', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: 'popup', component: DemoShell },
          { path: 'sidebar', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('coerces embed → sidebar when App mode turns on', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/embed');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      appMode: () => 'on' | 'off';
      onAppModeChange(v: 'on' | 'off'): void;
    };
    expect(cmp.appMode()).toBe('off');

    cmp.onAppModeChange('on');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(cmp.appMode()).toBe('on');
    expect(router.url).toContain('/sidebar');
  });

  it('turning App mode off keeps the current route', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/sidebar');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      appMode: { (): 'on' | 'off'; set(v: 'on' | 'off'): void };
      onAppModeChange(v: 'on' | 'off'): void;
    };
    cmp.appMode.set('on');
    fx.detectChanges();

    cmp.onAppModeChange('off');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(cmp.appMode()).toBe('off');
    expect(router.url).toContain('/sidebar');
    expect(router.url).not.toContain('/embed');
  });

  it('selecting embed while App mode on turns App mode off', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/sidebar');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      appMode: { (): 'on' | 'off'; set(v: 'on' | 'off'): void };
      onModeChange(next: string): void;
    };
    cmp.appMode.set('on');
    fx.detectChanges();

    cmp.onModeChange('embed');
    fx.detectChanges();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(cmp.appMode()).toBe('off');
  });
});

describe('DemoShell — App-mode cockpit layout', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: 'popup', component: DemoShell },
          { path: 'sidebar', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('renders the map backdrop + itinerary overlay and forces drawer sidenav in popup App mode', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/popup');
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();

    const cmp = fx.componentInstance as unknown as {
      appMode: { (): 'on' | 'off'; set(v: 'on' | 'off'): void };
      sidenavMode: () => string;
    };

    cmp.appMode.set('on');
    fx.detectChanges();

    // App mode collapses the sidenav to its hamburger drawer.
    expect(cmp.sidenavMode()).toBe('drawer');

    // Popup App mode renders the full-bleed map backdrop + floating itinerary.
    const el = fx.nativeElement as HTMLElement;
    expect(el.querySelector('.demo-shell__app-body')).toBeTruthy();
    expect(el.querySelector('app-map-canvas')).toBeTruthy();
    expect(el.querySelector('app-itinerary-panel')).toBeTruthy();
  });
});

// ── Itinerary ↔ checkpoint sync (Task 9) ────────────────────────────────────

/** A FakeStreamTransport that records the payload of the most recent
 *  submit so a spec can assert the shell's state injection. */
class CapturingTransport extends FakeStreamTransport {
  lastPayload: unknown = undefined;
  constructor() {
    super({ delayMs: 0 });
  }
  /** A session without a thread creates one before its first run. */
  override async createThread(): Promise<string> {
    return 'capturing-thread';
  }
  override async *stream(
    assistantId: string,
    threadId: string | null,
    payload: unknown,
    signal: AbortSignal,
    options?: Parameters<AgentTransport['stream']>[4],
  ) {
    this.lastPayload = payload;
    yield* super.stream(assistantId, threadId, payload, signal, options);
  }
}

describe('shouldSyncCheckpoint — push-gate predicate', () => {
  it('pushes when a thread exists and content changed', () => {
    expect(shouldSyncCheckpoint('thread-1', '[1]', '[0]')).toBe(true);
  });

  it('never pushes without a thread id', () => {
    expect(shouldSyncCheckpoint(null, '[1]', '[0]')).toBe(false);
  });

  it('skips when the content already matches lastSynced (echo-loop guard)', () => {
    expect(shouldSyncCheckpoint('thread-1', '[1]', '[1]')).toBe(false);
  });
});

describe('isConflict — retry only the mid-run 409', () => {
  it('is true for a 409 status', () => {
    expect(isConflict({ status: 409 })).toBe(true);
  });

  it('is true when the message mentions 409/conflict', () => {
    expect(isConflict(new Error('Request failed: 409 Conflict'))).toBe(true);
  });

  it('is false for other errors (terminal — do not retry)', () => {
    expect(isConflict({ status: 404 })).toBe(false);
    expect(isConflict(new Error('Unauthorized'))).toBe(false);
    expect(isConflict(null)).toBe(false);
  });
});

describe('extractItinerary — value → stops', () => {
  it('returns the itinerary array from a state value', () => {
    const stops: ItineraryStop[] = [{ id: 'x', day: 1, place: 'Louvre' }];
    expect(extractItinerary({ itinerary: stops })).toEqual(stops);
  });

  it('returns null when no itinerary present', () => {
    expect(extractItinerary({ messages: [] })).toBeNull();
    expect(extractItinerary(undefined)).toBeNull();
    expect(extractItinerary({ itinerary: 'not-an-array' })).toBeNull();
  });
});

/** The demo agent over a transport a spec can read, in place of the backend. */
function capturingAgent(transport: AgentTransport) {
  return provideAgent(DEMO_AGENT_REF, {
    createSession: async (context) =>
      createSession({
        assistantId: 'fake',
        transport,
        threadId: context.threadId,
        onThreadId: context.onThreadId,
      }) as DemoSession,
  });
}

describe('DemoShell — submit injects itinerary into state', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        threadsAdapterProvider,
        ItineraryStore,
        provideRouter([
          { path: 'embed', component: DemoShell },
          { path: '', pathMatch: 'full', redirectTo: 'embed' },
          { path: '**', redirectTo: 'embed' },
        ]),
      ],
    });
  });

  it('forwards store.stops() as state.itinerary on submit', async () => {
    const capturing = new CapturingTransport();
    const store = new ItineraryStore();
    // Override the component-scoped agent so its transport is capturable,
    // and share the SAME store instance the shell injects.
    TestBed.overrideComponent(DemoShell, {
      set: {
        providers: [
          { provide: ItineraryStore, useValue: store },
          ...capturingAgent(capturing),
        ],
      },
    });

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const shell = fx.componentInstance;

    store.add(1, 'Louvre');
    await shell.agent.submit({ message: 'hi' });

    const payload = capturing.lastPayload as {
      itinerary?: ItineraryStop[];
      messages?: { content?: unknown }[];
    };
    expect(payload.itinerary).toEqual(store.stops());
    expect(payload.itinerary?.[0].place).toBe('Louvre');
    // The state rides with the message; it does not replace it.
    expect(payload.messages?.map((message) => message.content)).toEqual(['hi']);
  });

  it('adds the shell state to a plain-text submit and keeps the state the caller sent', async () => {
    const capturing = new CapturingTransport();
    TestBed.overrideComponent(DemoShell, {
      set: { providers: [ItineraryStore, ...capturingAgent(capturing)] },
    });

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const shell = fx.componentInstance;

    await shell.agent.submit('hello');
    expect((capturing.lastPayload as { model?: unknown }).model).toBe(shell.model());

    await shell.agent.submit({ message: 'again', state: { gen_ui_mode: 'json-render' } });
    const payload = capturing.lastPayload as { model?: unknown; gen_ui_mode?: unknown };
    // The shell's live selection wins over a state the caller supplied.
    expect(payload.gen_ui_mode).toBe(shell.genUiMode());
    expect(payload.model).toBe(shell.model());
  });

  it('sends the chosen format as state.gen_ui_mode, one of the three values', async () => {
    const capturing = new CapturingTransport();
    TestBed.overrideComponent(DemoShell, {
      set: { providers: [ItineraryStore, ...capturingAgent(capturing)] },
    });

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const shell = fx.componentInstance;

    expect(shell.genUiMode()).toBe('a2ui');
    for (const mode of ['a2ui', 'json-render', 'answer-ui']) {
      shell.genUiMode.set(mode);
      await shell.agent.submit({ message: `in ${mode}` });
      expect((capturing.lastPayload as { gen_ui_mode?: unknown }).gen_ui_mode).toBe(mode);
    }
  });

  it('submits the live control kinds separately from used settings and clears old hints', async () => {
    const capturing = new CapturingTransport();
    TestBed.overrideComponent(DemoShell, {
      set: { providers: [ItineraryStore, ...capturingAgent(capturing)] },
    });
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const shell = fx.componentInstance;
    shell.genUiMode.set('answer-ui');
    await shell.agent.submit('Show a slider');
    const rendered = { message: 'fake-ai-1', controls: ['number'] as const, changed: false };
    const release = answerUiSettings.track(
      () => undefined,
      (id) => ({ ...rendered, message: id }),
    );
    try {
      await shell.agent.submit('What is the value?');
      expect(capturing.lastPayload).toMatchObject({ answer_ui_rendered: rendered, answer_ui_settings: [] });
      shell.genUiMode.set('json-render');
      await shell.agent.submit('Use a different format');
      expect((capturing.lastPayload as DemoState).answer_ui_rendered).toBeUndefined();
      shell.genUiMode.set('answer-ui');
    } finally {
      release();
    }
    await shell.agent.submit({ message: 'Again', state: { answer_ui_rendered: rendered } });
    expect((capturing.lastPayload as DemoState).answer_ui_rendered).toBeUndefined();
  });

  it('passes one Answer UI registration to every surface, and it refuses a bare fence', () => {
    TestBed.overrideComponent(DemoShell, {
      set: { providers: [ItineraryStore, ...capturingAgent(new CapturingTransport())] },
    });
    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const { answers } = fx.componentInstance;

    expect(typeof answers.component).toBe('function');
    // Text alone never authorizes: no turn of this shell and no mark from the graph.
    expect(answers.accepts?.({
      id: 'restored',
      role: 'assistant',
      content: '```answer-ui-v1\nfunction Answer() { return <stack><text>x</text></stack> }\n```',
      delivery: { generation: 'restored', phase: 'complete', outcome: 'success' },
    })).toBe(false);
    expect(answers.accepts?.({
      id: 'marked',
      role: 'assistant',
      content: 'x',
      delivery: { generation: 'marked', phase: 'complete', outcome: 'success' },
      extra: { additional_kwargs: { generative_ui_format: 'answer-ui' } },
    })).toBe(true);
  });

  it('sends reasoning_effort null by default and the explicit choice otherwise', async () => {
    const capturing = new CapturingTransport();
    TestBed.overrideComponent(DemoShell, {
      set: {
        providers: [
          ItineraryStore,
          ...capturingAgent(capturing),
        ],
      },
    });

    const fx = TestBed.createComponent(DemoShell);
    fx.detectChanges();
    const shell = fx.componentInstance;

    // No selection → the model's own default effort applies server-side.
    expect(shell.effort()).toBe('default');
    await shell.agent.submit({ message: 'hi' });
    expect((capturing.lastPayload as { reasoning_effort?: unknown }).reasoning_effort).toBeNull();

    shell.effort.set('high');
    await shell.agent.submit({ message: 'again' });
    expect((capturing.lastPayload as { reasoning_effort?: unknown }).reasoning_effort).toBe('high');
  });
});

describe('withSubmitState — turn record', () => {
  function fakeAgent() {
    const sent: unknown[] = [];
    let settle: (outcome: 'success') => void = () => undefined;
    const agent = {
      submit: (input: unknown) => {
        sent.push(input);
        return new Promise<'success'>((resolve) => (settle = resolve));
      },
    } as unknown as DemoAgent;
    return { agent, sent, settle: () => settle('success') };
  }

  it('tells the record what the turn is sent with before the run starts, and ends it when the run ends', async () => {
    const { agent, sent, settle } = fakeAgent();
    const events: string[] = [];
    const derived = withSubmitState(
      agent,
      () => ({ gen_ui_mode: 'answer-ui' }),
      (state) => {
        events.push(`sent:${state.gen_ui_mode}:${sent.length}`);
        return () => events.push('ended');
      },
    );

    const run = derived.submit('simulate a delay');
    // Recorded before the agent saw the turn, and still open while it runs.
    expect(events).toEqual(['sent:answer-ui:0']);
    expect(sent).toEqual([{ message: 'simulate a delay', state: { gen_ui_mode: 'answer-ui' } }]);
    settle();
    await run;
    await Promise.resolve();
    expect(events).toEqual(['sent:answer-ui:0', 'ended']);
  });

  it('records nothing for a run with no message', () => {
    const { agent, sent } = fakeAgent();
    const onTurn = vi.fn(() => () => undefined);
    void withSubmitState(agent, () => ({ gen_ui_mode: 'answer-ui' }), onTurn).submit(null as never);
    expect(onTurn).not.toHaveBeenCalled();
    expect(sent).toEqual([null]);
  });
});

describe('withRerunPreference — regenerate and edit', () => {
  // Both restart a turn from the checkpoint saved before its prompt and
  // resend only text. That checkpoint holds an earlier turn's Gen UI mode, or
  // none, so the preference travels as the run's metadata.
  const message = (id: string, role: 'user' | 'assistant') => ({ id, role, content: id });
  function fakeSession(branching = true) {
    let settle: (outcome: 'success') => void = () => undefined;
    const run = () => new Promise<'success'>((resolve) => (settle = resolve));
    const regenerate = vi.fn<(messageId: string, options?: unknown) => Promise<'success'>>(run);
    const edit = vi.fn<(messageId: string, content: string, options?: unknown) => Promise<'success'>>(run);
    const submit = vi.fn(run);
    const session = {
      get threadId() {
        return 'thread-1';
      },
      getSnapshot: () => ({
        messages: [message('u1', 'user'), message('a1', 'assistant'), message('u2', 'user'), message('a2', 'assistant')],
      }),
      submit,
      ...(branching ? { regenerate, edit } : {}),
    } as unknown as DemoSession;
    return { session, regenerate, edit, submit, settle: () => settle('success') };
  }

  it('regenerates in the preference chosen at that time, sent as run metadata', () => {
    const { session, regenerate } = fakeSession();
    let mode = 'a2ui';
    const derived = withRerunPreference(session, () => mode);
    mode = 'answer-ui';
    void derived.regenerate?.('a2');
    expect(regenerate).toHaveBeenCalledWith('a2', { metadata: { gen_ui_mode: 'answer-ui' } });
  });

  it('sends an edit the same way and keeps the run options it was given', () => {
    const { session, edit } = fakeSession();
    const signal = new AbortController().signal;
    const config = { tags: ['demo'], configurable: { tenant: 't1' } };
    void withRerunPreference(session, () => 'json-render').edit?.('u2', 'Another dashboard', {
      signal,
      config,
      metadata: { source: 'edit', gen_ui_mode: 'x' },
    });
    expect(edit).toHaveBeenCalledWith('u2', 'Another dashboard', {
      signal,
      config,
      metadata: { source: 'edit', gen_ui_mode: 'json-render' },
    });
  });

  it('sends where the person left the controls beside the preference, read when the run starts', () => {
    const { session, regenerate, edit } = fakeSession();
    const used = [{ message: 'a1', block: 0, controls: [{ label: 'MPG', value: 31 }], shows: [] }];
    const rendered = { message: 'a1', controls: ['number'], changed: true };
    let metadata = {};
    const derived = withRerunPreference(session, () => 'answer-ui', undefined, () => metadata);
    metadata = { answer_ui_settings: used, answer_ui_rendered: rendered };
    void derived.regenerate?.('a2');
    void derived.edit?.('u2', 'Again');
    const sent = { metadata: { gen_ui_mode: 'answer-ui', answer_ui_settings: used, answer_ui_rendered: rendered } };
    expect(regenerate).toHaveBeenCalledWith('a2', sent);
    expect(edit).toHaveBeenCalledWith('u2', 'Again', sent);
  });

  it('reads the controls for the message being answered and the current mode', () => {
    const { session } = fakeSession();
    const read = vi.fn(() => ({}));
    let mode = 'answer-ui';
    const derived = withRerunPreference(session, () => mode, undefined, read);
    void derived.regenerate?.('a2');
    mode = 'a2ui';
    void derived.edit?.('u1', 'Again');
    expect(read).toHaveBeenNthCalledWith(1, 'a2', 'answer-ui');
    expect(read).toHaveBeenNthCalledWith(2, 'u1', 'a2ui');
  });

  it('tells the record which turn is open, without the prompt that turn sends again, and ends it with the run', async () => {
    const { session, settle } = fakeSession();
    const events: string[] = [];
    const derived = withRerunPreference(session, () => 'answer-ui', (mode, transcript) => {
      events.push(`${mode}:${transcript.join(',')}`);
      return () => events.push('ended');
    });

    // The prompt behind a2 is u2: the record must see it as this turn's.
    const regenerated = derived.regenerate?.('a2');
    expect(events).toEqual(['answer-ui:u1,a1,a2']);
    settle();
    await regenerated;
    await Promise.resolve();
    expect(events).toEqual(['answer-ui:u1,a1,a2', 'ended']);

    const edited = derived.edit?.('u1', 'Edited');
    expect(events.at(-1)).toBe('answer-ui:a1,u2,a2');
    settle();
    await edited;
    await Promise.resolve();
    expect(events.at(-1)).toBe('ended');
  });

  it('ends the turn when the session refuses the command', async () => {
    const { session, regenerate } = fakeSession();
    regenerate.mockRejectedValueOnce(new Error('running'));
    const ended = vi.fn();
    const derived = withRerunPreference(session, () => 'answer-ui', () => ended);
    await expect(derived.regenerate?.('a2')).rejects.toThrow('running');
    await Promise.resolve();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('adds nothing when no preference is known yet', () => {
    const { session, regenerate } = fakeSession();
    const options = { metadata: { a: 1 } };
    void withRerunPreference(session, () => undefined).regenerate?.('a2', options);
    expect(regenerate).toHaveBeenCalledWith('a2', options);
  });

  it('keeps every other member, and offers the two commands only when the session has them', () => {
    const { session, submit } = fakeSession(false);
    const derived = withRerunPreference(session, () => 'answer-ui');
    expect(derived.regenerate).toBeUndefined();
    expect(derived.edit).toBeUndefined();
    expect('regenerate' in derived).toBe(false);
    expect(derived.threadId).toBe('thread-1');
    expect(derived.submit).toBe(submit);
  });
});
