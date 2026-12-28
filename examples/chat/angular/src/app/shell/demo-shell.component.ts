import {
  Component,
  ChangeDetectionStrategy,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  signal,
  inject,
  untracked,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs/operators';
import {
  injectAgent,
  injectThreadDirectory,
  provideAgent,
  refreshOnRunEnd,
  withAgentOverrides,
} from '@threadplane/angular';
import {
  createLangGraphClient,
  type LangGraphRunOptions,
  type LangGraphSubmitState,
  type LangGraphTelemetrySink,
} from '@threadplane/langgraph';
import { DEMO_AGENT_REF, type DemoAgent, type DemoSession, type DemoState } from './agent-ref';
import { createDemoSession, SUBAGENT_TOOL_NAMES } from './demo-session';
import type { DemoThreadDirectory } from './demo-threads';
import { ItineraryStore, type ItineraryStop } from '../itinerary-store';
import { itineraryClientTools } from '../client-tools';
import { ThreadplaneTelemetryService } from '@threadplane/telemetry/browser';
import {
  ChatHistorySearchPaletteComponent,
  STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY,
  injectThreadRouting,
  type InterruptAction,
  type ThreadMatch,
} from '@threadplane/angular/chat';
import {
  ChatSidenavComponent,
  ChatSidenavScrimComponent,
  type ChatSidenavMode,
  type ThreadActionAdapter,
  type Thread,
  type ProjectActionAdapter,
} from '@threadplane/angular/chat/threads';
import {
  ChatSelectComponent,
} from '@threadplane/angular/chat/select';
import { PalettePersistence, currentPaletteValue, isOfferedPaletteValue, type PaletteKey } from './palette-persistence.service';
import { ProjectsService } from './projects.service';
import { MapCanvasComponent } from '../map-canvas.component';
import { ItineraryPanelComponent } from '../itinerary-panel.component';
import { DEMO_AGENT } from './shell-tokens';
import { createCanonicalDemoRuntimeTelemetrySink, oncePerAgent } from './runtime-telemetry';
import { ANSWER_UI_MODE, createAnswerUiProvenance } from './answer-ui-provenance';
import { e2eAnswerUiRefused } from './e2e-overrides';
import { answerUiSettings, demoAnswerUi, type AnswerUiTurn } from '../answer-ui';
import { environment } from '../../environments/environment';

export type DemoMode = 'embed' | 'popup' | 'sidebar';

const MODES: readonly DemoMode[] = ['embed', 'popup', 'sidebar'] as const;
const TELEMETRY_SURFACE = 'canonical_demo';

// ── Per-instance agent wiring (Option B) ────────────────────────────────────
// The agent's config is genuinely per-component: it watches the active-thread
// signal, mirrors auto-created ids back, and routes telemetry through the
// shell's model selection. `provideAgent({...})` takes a static config object,
// so the pieces it needs at construction time live at module scope here and the
// DemoShell instance reads/writes the same signals. The demo bootstraps a
// single DemoShell, so module scope is equivalent to instance scope.
const threadIdState = signal<string | null>(null);
// Populated by the DemoShell `agent` field initializer. Every session the
// agent creates delegates telemetry to this sink so it can read the live
// model selection + injected telemetry service (which the static config can't).
let telemetrySink: LangGraphTelemetrySink | undefined;
// Which assistant messages may host Answer UI blocks. Module scope for
// the same reason: `createSession` below tells it when a session starts.
const answerUiProvenance = createAnswerUiProvenance({ refused: e2eAnswerUiRefused });
// The Gen UI preference at the time of the read. Populated by the DemoShell
// `agent` field initializer, like `telemetrySink`: `createSession` below
// wraps each session's regenerate and edit with it.
let readGenUiMode: (() => string) | undefined;
/** Read the preceding reply before read() counts the new send. */
function usedSettings(messages: AnswerUiTurn['messages'], mode: string, target?: string) {
  const turn = { messages, target };
  return {
    answer_ui_rendered: mode === ANSWER_UI_MODE ? answerUiSettings.rendered?.(turn) : undefined,
    answer_ui_settings: answerUiSettings.read(turn),
  };
}

/**
 * The agent the shell hands out: the injected agent, with `submit` adding the
 * shell's live selections to the run's input state. The injected `Agent`
 * cannot be patched in place, so this is derived from it with
 * `withAgentOverrides`; every other member is the injected agent's own. Chat
 * keys its per-agent state on the agent object, so the shell hands this one
 * derived agent (`DEMO_AGENT`) to every surface. A run with no message (`submit(null)`) is passed
 * through untouched: it continues the thread from its saved state.
 *
 * `regenerate` and `edit` are the session's own commands: they answer a
 * prompt again from the checkpoint saved before it. Only the prompt's text is
 * sent again, so those runs do not carry the selections this submit adds.
 * The Gen UI preference reaches them another way: see `withRerunPreference`.
 *
 * `onTurn`, when given, is told the state each turn is sent with, before the
 * run starts, and returns the call to make when that run has ended.
 */
export function withSubmitState(
  agent: DemoAgent,
  readState: () => LangGraphSubmitState<DemoState>,
  onTurn?: (state: LangGraphSubmitState<DemoState>) => () => void,
): DemoAgent {
  const submit: DemoAgent['submit'] = (input, options) => {
    if (input == null) return agent.submit(input, options);
    const given = typeof input === 'string' ? { message: input } : input;
    const state = readState();
    const ended = onTurn?.(state);
    const run = agent.submit({ ...given, state: { ...given.state, ...state } }, options);
    if (ended) void run.then(ended, ended);
    return run;
  };
  return withAgentOverrides(agent, { submit });
}

/**
 * The session the agent runs on: `session`, with `regenerate` and `edit`
 * carrying the Gen UI preference.
 *
 * Both restart a turn from the checkpoint saved before its prompt and resend
 * only text. That checkpoint holds an earlier turn's `gen_ui_mode`, or none,
 * so an Answer UI answer would be regenerated as something else. These
 * send the current preference as run metadata (`metadata.gen_ui_mode`), where
 * the graph reads it; the answer is produced in the format chosen now, as the
 * next submitted turn would be. Metadata belongs to that one run, while the
 * server keeps `config.configurable` on the thread. The model and effort
 * selections are still the checkpoint's.
 *
 * `onTurn`, when given, is told the preference and the ids of the messages
 * on screen, without the prompt the turn sends again, before the run starts.
 * It returns the call to make when that run has ended.
 *
 * `readMetadata`, when given, adds to the run's metadata: where the person
 * left the controls, which these runs cannot carry as input state either. It
 * is given the id of the message regenerated or edited and the current mode.
 *
 * The two commands are wrapped on the session, not on the agent, so a
 * session that cannot branch keeps not offering them.
 */
export function withRerunPreference(
  session: DemoSession,
  readMode: () => string | null | undefined,
  onTurn?: (mode: string, transcript: readonly string[]) => () => void,
  readMetadata?: (target: string, mode: string) => LangGraphRunOptions['metadata'],
): DemoSession {
  const withPreference = (options: LangGraphRunOptions | undefined, mode: string, target: string): LangGraphRunOptions => ({
    ...options,
    metadata: { ...options?.metadata, ...readMetadata?.(target, mode), gen_ui_mode: mode },
  });
  /** The ids on screen, without `promptId`: that message is the turn's own. */
  const without = (promptId: string | undefined): string[] =>
    session.getSnapshot().messages.map((message) => message.id).filter((id) => id !== promptId);
  /** The prompt an assistant message answers: the last user message before it. */
  const promptOf = (messageId: string): string | undefined => {
    const messages = session.getSnapshot().messages;
    const at = messages.findIndex((message) => message.id === messageId);
    for (let index = at - 1; index >= 0; index--) {
      if (messages[index].role === 'user') return messages[index].id;
    }
    return undefined;
  };
  function turn<T>(mode: string, promptId: string | undefined, start: () => Promise<T>): Promise<T> {
    const ended = onTurn?.(mode, without(promptId));
    let run: Promise<T>;
    try {
      run = start();
    } catch (error) {
      ended?.();
      throw error;
    }
    if (ended) void run.then(ended, ended);
    return run;
  }
  // The session's own commands, called on the session.
  const { regenerate: again, edit: change } = session;
  const regenerate: DemoSession['regenerate'] = again && ((messageId, options) => {
    const mode = readMode();
    if (mode == null) return again.call(session, messageId, options);
    return turn(mode, promptOf(messageId), () => again.call(session, messageId, withPreference(options, mode, messageId)));
  });
  const edit: DemoSession['edit'] = change && ((messageId, content, options) => {
    const mode = readMode();
    if (mode == null) return change.call(session, messageId, content, options);
    return turn(mode, messageId, () => change.call(session, messageId, content, withPreference(options, mode, messageId)));
  });
  // Own members are copied with their descriptors so getters such as
  // `threadId` keep reading the session.
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(session),
      ...(regenerate && { regenerate: { value: regenerate, enumerable: true } }),
      ...(edit && { edit: { value: edit, enumerable: true } }),
    },
  ) as DemoSession;
}

/** Parse `/embed`, `/embed/<threadId>`, `/popup/<threadId>` etc. into
 *  `{mode, threadId}`. Source of truth for URL ↔ signal sync — see
 *  spec 2026-05-20-url-thread-routing-design.md. */
function parseUrl(url: string): { mode: DemoMode; threadId: string | null } {
  const segs = url.split('?')[0].split('#')[0].split('/').filter(Boolean);
  const mode = (MODES as readonly string[]).includes(segs[0]) ? (segs[0] as DemoMode) : 'embed';
  const threadId = segs[1] && segs[1].length > 0 ? segs[1] : null;
  return { mode, threadId };
}

// ── Itinerary ↔ checkpoint sync helpers (Task 9) ────────────────────────────
// Extracted as pure functions so the sync decisions are unit-testable without
// driving the agent's derived `state()`/`status()` signals (which the fake
// transport harness can't emit). The effects below stay thin wrappers.

/**
 * Decide whether to push the working itinerary to the durable checkpoint.
 * Returns true when a thread exists and the itinerary changed since the last
 * sync. The `json === lastJson` check is the echo-loop guard: hydration stamps
 * `lastSyncedItinerary` with the incoming server JSON, so the re-fired push
 * effect sees "no change" and skips — making hydrate→push→hydrate converge.
 *
 * Run-state is intentionally NOT gated. The client-tool resume loop keeps the
 * agent loading for the whole plan, so a run-gated push never fires with the
 * final itinerary; instead the push attempts anyway and retries on the 409 a
 * mid-run `updateState` returns, until the run settles (see the push effect).
 */
export function shouldSyncCheckpoint(
  threadId: string | null,
  json: string,
  lastJson: string,
): boolean {
  if (!threadId) return false;
  return json !== lastJson;
}

/** Pull the itinerary array out of a graph-state `state()` snapshot, or null
 *  when the state has no (well-formed) itinerary to hydrate from. */
export function extractItinerary(value: unknown): ItineraryStop[] | null {
  if (value && typeof value === 'object') {
    const itin = (value as { itinerary?: unknown }).itinerary;
    if (Array.isArray(itin)) return itin as ItineraryStop[];
  }
  return null;
}

/** Cap on checkpoint-push retries — a backstop so a persistently-failing thread
 *  can't spin an unbounded background retry loop. */
export const MAX_PUSH_RETRIES = 20;

/** A mid-run `updateState` returns HTTP 409 (the client-tool resume loop is
 *  streaming); that is the ONLY error worth retrying. Any other failure
 *  (404/auth/500) is terminal for this best-effort sync. */
export function isConflict(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 409) return true;
  return /\b409\b|conflict/i.test(String((err as { message?: string })?.message ?? err));
}

@Component({
  selector: 'demo-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    CdkTrapFocus,
    ChatSidenavComponent,
    ChatSidenavScrimComponent,
    ChatHistorySearchPaletteComponent,
    ChatSelectComponent,
    MapCanvasComponent,
    ItineraryPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './demo-shell.component.html',
  styleUrl: './demo-shell.component.css',
  providers: [
    // The graph may write an answer again under its id to correct one
    // interactive block. A production build draws the new text by default. A
    // development build takes it for a mistake and throws.
    { provide: STREAMING_MARKDOWN_CONTRACT_VIOLATION_POLICY, useValue: 'rebuild' },
    // Scoped agent (Option B): the agent follows the active-thread signal,
    // mirrors auto-created ids back, and routes telemetry through the shell's
    // model selection — all per-instance. The telemetry sink delegates to the
    // shell-built sink (populated in the constructor) since the real sink needs
    // the injected telemetry service + live model() read.
    // Typed via DEMO_AGENT_REF so injectAgent(DEMO_AGENT_REF) returns an
    // Agent<DemoSession>. The agent asks for a new session on every thread
    // switch; the client options arrive in `context` from AGENT_CLIENT_OPTIONS.
    provideAgent(DEMO_AGENT_REF, {
      threadId: threadIdState,
      onThreadId: (id: string) => {
        // The signal→URL effect picks this up and stamps the new id
        // into the URL — no persistence write needed any more, URL is
        // the source of truth.
        threadIdState.set(id);
      },
      createSession: async (context) => {
        // A new session shows another thread, or this one restored: nothing
        // the shell saw being produced before vouches for its messages.
        answerUiProvenance.sessionStarted();
        const session = createDemoSession(context, {
          // Relates `research` tool calls to the child graphs they start, so
          // agent.subagents() carries each child's tool call and task.
          subagentToolNames: SUBAGENT_TOOL_NAMES,
          // At most one render per frame while tokens stream.
          throttle: 16,
          telemetry: (event) => telemetrySink?.(event),
        });
        // A regenerated or edited turn is asked for in the current Gen UI
        // preference, and recorded like a submitted one.
        return withRerunPreference(
          session,
          () => readGenUiMode?.(),
          (mode, transcript) => answerUiProvenance.turnSubmitted(mode, transcript),
          (target, mode) => usedSettings(session.getSnapshot().messages, mode, target),
        );
      },
    }),
    { provide: DEMO_AGENT, useFactory: () => inject(DemoShell).agent },
  ],
})
export class DemoShell {
  private readonly router = inject(Router);
  private readonly persistence = inject(PalettePersistence);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly threadsSvc = injectThreadDirectory<DemoThreadDirectory>();
  protected readonly projectsSvc = inject(ProjectsService);
  private readonly telemetry = inject(ThreadplaneTelemetryService);

  /** Shared working copy of the itinerary — an app-wide singleton (provided in
   *  app.config.ts) so this shell, the panel, and the map read/write ONE store. */
  protected readonly itinerary = inject(ItineraryStore);

  /** Frontend-owned itinerary client tools, forwarded to the chat mode
   *  components (`[clientTools]`) so the agent can read/mutate the panel.
   *  Built here (an injection context) since the registry injects the store. */
  readonly clientTools = itineraryClientTools();

  /** Out-of-band SDK client used to push the working itinerary to the durable
   *  checkpoint (`threads.updateState`) between runs. */
  private readonly lgClient = createLangGraphClient(environment.langGraphApiUrl);

  /** JSON of the last itinerary we synced (either pushed OR hydrated). Breaks
   *  the hydrate→push→hydrate echo loop — see `shouldSyncCheckpoint`. */
  private lastSyncedItinerary = '';

  constructor() {
    const host = this.host;
    const destroyRef = inject(DestroyRef);
    // The persistent drawer is modal only on narrow screens (or in App mode).
    // Keep its focus lifecycle local to the demo; search temporarily takes over.
    let previousDrawer = false;
    let previousPalette = false;
    let previousMode = this.sidenavMode();
    afterRenderEffect(() => {
      const mode = this.sidenavMode();
      const drawer = mode === 'drawer' && this.drawerOpen();
      const palette = this.paletteOpen();
      const nav = host.querySelector<HTMLElement>('chat-sidenav');
      const focus = (selector: string) => host.querySelector<HTMLElement>(selector)?.focus();
      if (!palette) {
        if (previousPalette) {
          const opener = this.searchOpener;
          if (opener?.isConnected && !opener.closest('[inert]')) opener.focus();
          else focus(mode === 'drawer' && !drawer ? '.demo-shell__hamburger' : 'chat-sidenav [aria-label="Search conversations"]');
          this.searchOpener = null;
        } else if (drawer && !previousDrawer) {
          focus('chat-sidenav [aria-label="Close conversations"]');
        } else if (previousDrawer && !drawer) {
          focus(mode === 'drawer' ? '.demo-shell__hamburger' : 'chat-sidenav [aria-label="New chat"]');
        } else if (mode === 'drawer' && previousMode !== 'drawer' && nav?.contains(this.document.activeElement)) {
          focus('.demo-shell__hamburger');
        }
      }
      previousDrawer = drawer;
      previousPalette = palette;
      previousMode = mode;
    });
    effect(() => {
      if (this.sidenavMode() !== 'drawer') this.drawerOpen.set(false);
    });
    afterNextRender(() => {
      const shell = host.querySelector<HTMLElement>('.demo-shell');
      const toolbar = host.querySelector<HTMLElement>('.demo-shell__toolbar');
      if (!shell || !toolbar) return;
      // The toolbar wraps with the viewport and selected labels. Fixed
      // navigation must clear its actual border box, including the divider.
      const measure = () => shell.style.setProperty(
        '--demo-toolbar-height', `${toolbar.getBoundingClientRect().height}px`,
      );
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        measure();
        this.shellWidth.set(shell.clientWidth);
      });
      observer.observe(shell);
      observer.observe(toolbar, { box: 'border-box' });
      destroyRef.onDestroy(() => observer.disconnect());
    });
    const viewport = host.ownerDocument.defaultView?.visualViewport;
    if (viewport) {
      const resize = () => {
        if (viewport.scale !== 1) return;
        host.style.setProperty('--demo-viewport-height', `${viewport.height}px`);
        host.style.setProperty('--demo-viewport-top', `${viewport.offsetTop}px`);
      };
      resize();
      viewport.addEventListener('resize', resize);
      viewport.addEventListener('scroll', resize);
      inject(DestroyRef).onDestroy(() => {
        viewport.removeEventListener('resize', resize);
        viewport.removeEventListener('scroll', resize);
      });
    }
    // Reflect the chosen theme onto <html data-theme="..."> so the
    // global stylesheet's scoped --a2ui-* overrides activate. Runs on
    // signal change including initial mount (read from persistence).
    effect(() => {
      this.document.documentElement.setAttribute('data-theme', this.theme());
    });

    // App-wide color scheme: drives the demo page bg/text via
    // `data-color-scheme` and the chat-lib internals via
    // `data-threadplane-chat-theme`. The pre-bootstrap script in index.html
    // applies the initial value before stylesheets load; this effect
    // keeps both attrs synced after Angular takes over and also
    // auto-syncs the A2UI theme dropdown when it sits on a default
    // preset — material picks are left alone since the user opted in.
    effect(() => {
      const scheme = this.colorScheme();
      const html = this.document.documentElement;
      html.setAttribute('data-color-scheme', scheme);
      html.setAttribute('data-threadplane-chat-theme', scheme);
      const currentTheme = this.theme();
      if (currentTheme === 'default-dark' || currentTheme === 'default-light') {
        const next = scheme === 'light' ? 'default-light' : 'default-dark';
        if (currentTheme !== next) {
          this.theme.set(next);
        }
      }
    });

    // Refresh threads list whenever the active thread changes (e.g. after
    // create or switch) so the panel stays up to date. The effect also
    // covers the initial load (fires synchronously on first reactive read).
    effect(() => {
      void this.threadIdSignal();
      void this.threadsSvc.refresh();
    });

    // Thread routing: binds threadIdState ↔ URL. Restores id from URL on
    // load, stamps signal changes into the URL, and validates thread ids
    // (redirecting to the bare mode path on 404). Replaces the three
    // hand-rolled effects that previously lived here.
    injectThreadRouting({
      threadId: threadIdState,
      threadIdFromUrl: (u) => parseUrl(u).threadId,
      toCommands: (id) => (id ? ['/', this.mode(), id] : ['/', this.mode()]),
      validate: (id) => this.threadsSvc.getThread(id).then(Boolean),
    });

    // URL → knob signals. Tracks urlState() so it re-fires on every
    // NavigationEnd (mode changes, query-param-only navigations both
    // emit). hydrateFromQuery is untracked-called because it reads
    // every knob signal and we don't want this effect to retrigger
    // itself when it writes them.
    effect(() => {
      void this.urlState();
      untracked(() => this.hydrateFromQuery());
    });

    // Refresh threads list when an agent run completes. The backend writes
    // metadata.title on the first user message via generate_title;
    // a refresh after run-end picks up the new title in the drawer without
    // needing a manual thread switch or reload.
    refreshOnRunEnd(this.agent, this.threadsSvc);

    // ── Itinerary ↔ checkpoint sync (Task 9) ────────────────────────────────
    // The checkpoint (per-thread graph state) is the durable record; the
    // ItineraryStore is the live working copy. We sync client-authoritatively.

    // (2) Hydrate the store from the checkpoint on reload / thread switch.
    // Reads the agent's graph state(); when it carries an itinerary
    // array, replaces the working copy. Stamps lastSyncedItinerary with the
    // incoming JSON so the push effect below sees "no change" and skips —
    // this is the other half of the echo-loop guard.
    effect(() => {
      const incoming = extractItinerary(this.agent.state());
      if (incoming === null) return;
      // Don't let a behind/empty server snapshot wipe a populated local working
      // copy: during a plan the client tools fill the store before the checkpoint
      // catches up via the push below. Adopt an empty server itinerary only when
      // the store is itself empty (a genuine thread switch / fresh load).
      if (incoming.length === 0 && untracked(() => this.itinerary.stops()).length > 0) return;
      const json = JSON.stringify(incoming);
      if (json === this.lastSyncedItinerary) return;
      this.lastSyncedItinerary = json;
      this.itinerary.hydrate(incoming);
    });

    // (3) Push the working copy to the durable checkpoint on every change.
    // NOT run-gated: the client-tool resume loop keeps the agent loading for
    // the whole plan, so a mid-run write returns 409 — retry ONLY that (bounded
    // by MAX_PUSH_RETRIES) until the run settles so the final itinerary always
    // lands. Debounced ~1200ms; onCleanup cancels a superseded attempt. Any
    // non-conflict error is terminal — this is a best-effort sync, not a queue.
    effect((onCleanup) => {
      const stops = this.itinerary.stops();
      const tid = threadIdState();
      const json = JSON.stringify(stops);
      if (!shouldSyncCheckpoint(tid, json, this.lastSyncedItinerary)) return;
      let cancelled = false;
      let retries = 0;
      let timer: ReturnType<typeof setTimeout>;
      const attempt = async (): Promise<void> => {
        if (cancelled) return;
        try {
          await this.lgClient.threads.updateState(tid as string, {
            values: { itinerary: stops },
          });
          this.lastSyncedItinerary = json;
        } catch (err) {
          if (!cancelled && isConflict(err) && retries++ < MAX_PUSH_RETRIES) {
            timer = setTimeout(() => void attempt(), 1500);
          }
        }
      };
      timer = setTimeout(() => void attempt(), 1200);
      onCleanup(() => {
        cancelled = true;
        clearTimeout(timer);
      });
    });

    if (typeof window !== 'undefined') {
      const onResize = () => this.viewportWidth.set(window.innerWidth);
      window.addEventListener('resize', onResize);
      inject(DestroyRef).onDestroy(() => window.removeEventListener('resize', onResize));
    }
  }

  /** Parsed URL — single source for both the active mode AND the URL's
   *  thread id. Refreshes on every NavigationEnd so back/forward and
   *  programmatic navigations both feed downstream effects. */
  private readonly urlState = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => parseUrl(e.urlAfterRedirects)),
      startWith(parseUrl(this.router.url)),
      takeUntilDestroyed(),
    ),
    { initialValue: parseUrl(this.router.url) },
  );

  protected readonly mode = computed<DemoMode>(() => this.urlState().mode);

  /** Whether the Google Maps key is configured — App mode needs the map,
   *  so the toggle is disabled without it. */
  readonly hasMapsKey = (environment.googleMapsApiKey as string).length > 0;

  /** App mode: a presentational layer valid only in popup/sidebar (embed's
   *  full-bleed chat would cover the map). Persisted across reloads and
   *  mirrored to the `appmode` query param so shared links restore it. */
  readonly appMode = signal<'on' | 'off'>(this.initialAppMode());

  /** Mode parsed from the REAL browser path. Available immediately at
   *  bootstrap (unlike router.url, which reads '/' before the initial
   *  navigation settles), so App mode restores against the right route. */
  private locationMode(): DemoMode {
    const path = this.document.defaultView?.location.pathname ?? '';
    const seg = path.split('/').filter(Boolean)[0];
    return (MODES as readonly string[]).includes(seg) ? (seg as DemoMode) : 'embed';
  }

  /** App mode persists across reloads, but it can only run in popup/sidebar —
   *  embed is full-chat with no background for the map. Reads the `appmode`
   *  query param from the real browser URL (available at bootstrap, unlike
   *  ActivatedRoute), falling back to persistence. Starts off when the value
   *  isn't 'on' OR the current route is embed (e.g. a hand-typed
   *  /embed?appmode=on). */
  private initialAppMode(): 'on' | 'off' {
    const search = this.document.defaultView?.location.search ?? '';
    const raw = (new URLSearchParams(search).get('appmode') ??
      this.persistence.read('appMode')) as 'on' | 'off' | null;
    if (raw !== 'on') return 'off';
    return this.locationMode() === 'embed' ? 'off' : 'on';
  }

  /**
   * The `?featured=` id, if the URL carries one.
   *
   * Read once at construction like `appmode`, not tracked reactively: this
   * selects which welcome suggestion leads on a cold open (the website's live
   * demo tabs link here per section), and re-reading it mid-session would let a
   * later navigation reshuffle the chips under the user.
   *
   * Passed through untouched. `suggestionsForAppMode` treats it as a key and
   * ignores anything it does not recognise, so no validation is needed here —
   * and none should be added, since sanitising it here would imply it is ever
   * rendered as content.
   */
  readonly featuredSuggestionId: string | undefined = this.initialFeaturedId();

  private initialFeaturedId(): string | undefined {
    const search = this.document.defaultView?.location.search ?? '';
    return new URLSearchParams(search).get('featured') ?? undefined;
  }

  /**
   * Source of truth for the model picker. The shell owns it; the
   * patched submit injects it into state on every send.
   */
  readonly model = signal<string>(this.persistence.read('model') ?? 'gpt-6.2-sol');

  /**
   * Reasoning effort for the next submit. Persisted across reloads.
   * `'default'` sends no effort, so the model's own default applies.
   */
  readonly effort = signal<string>(this.persistence.read('effort') ?? 'default');

  /**
   * GenUI format for the next UI-render prompt: which tool the graph binds
   * (render_a2ui_surface or generate_json_render_spec), or, for
   * 'answer-ui', that the answer itself carries interactive blocks.
   * It changes the next turn only; earlier answers keep their own format.
   * Persisted across reloads.
   */
  readonly genUiMode = signal<string>(this.persistence.read('genUiMode') ?? 'a2ui');

  /**
   * A2UI theme preset for the rendered surface. Toggles a `data-theme`
   * attribute on the document root which the global stylesheet keys
   * scoped `--a2ui-*` overrides off. Persisted across reloads.
   */
  readonly theme = signal<string>(this.persistence.read('theme') ?? 'default-dark');

  /**
   * App-wide color scheme. Single source of truth for the demo page bg,
   * the chat lib's internal `data-threadplane-chat-theme`, and (when the A2UI
   * theme is on a default preset) the base A2UI theme. Persisted.
   */
  readonly colorScheme = signal<'light' | 'dark'>(
    (this.persistence.read('colorScheme') as 'light' | 'dark' | null) ?? 'dark',
  );

  /** Whether the threads drawer is open. Always starts closed on a fresh
   *  load — drawer mode is a transient UI state, not a persisted preference. */
  protected readonly drawerOpen = signal<boolean>(false);


  /** Whether the Cmd+K search palette is open. */
  protected readonly paletteOpen = signal<boolean>(false);
  private searchOpener: HTMLElement | null = null;
  protected readonly drawerModalOpen = computed(() =>
    this.sidenavMode() === 'drawer' && this.drawerOpen() && !this.paletteOpen(),
  );
  protected readonly conversationModalOpen = computed(() =>
    this.drawerModalOpen() || this.paletteOpen(),
  );

  /** Current palette query. Two-way bound. */
  protected readonly searchQuery = signal<string>('');

  /** Viewport width, refreshed on window resize. Drives drawer push/overlay decision. */
  private readonly viewportWidth = signal<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );

  /** Narrow composers use the same model control in the toolbar. */
  readonly showInlineModelPicker = computed(() => this.viewportWidth() >= 768);

  /**
   * User's chosen desktop sidenav mode. Persisted across reloads.
   * Below 768px the shell ignores this and forces drawer mode.
   */
  private readonly storedDesktopMode = signal<'expanded' | 'collapsed'>(
    (this.persistence.read('sidenavMode') as 'expanded' | 'collapsed' | null) ?? 'expanded',
  );

  /** Available width after the debug dock has taken its share of the viewport. */
  private readonly shellWidth = signal(0);
  protected readonly sidenavMode = computed<ChatSidenavMode>(() => {
    if (this.appMode() === 'on' || this.viewportWidth() < 768) return 'drawer';
    // A side dock can leave too little space for the expanded nav and composer.
    if (this.shellWidth() > 0 && this.shellWidth() < 680) return 'collapsed';
    return this.storedDesktopMode();
  });

  /** Active threads filtered by the selected project (or all when none selected). */
  protected readonly visibleThreads = computed<Thread[]>(() => {
    const sel = this.selectedProjectId();
    const all = this.threadsSvc.threads();
    return sel === null ? all : all.filter((t) => t.projectId === sel);
  });

  /** Only loaded titles are searched. The empty query shows the five most recent active threads. */
  protected readonly searchResults = computed<ThreadMatch[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const active = this.threadsSvc.threads();
    const rows = q
      ? [...active, ...this.threadsSvc.archivedThreads()]
          .filter(row => (row.title || row.id).toLowerCase().includes(q))
          .slice(0, 50)
      : [...active].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, 5);
    const names = new Map(this.projectsSvc.projects().map(p => [p.id, p.name]));
    const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
    return rows.map(row => ({
      id: row.id,
      title: row.title || row.id,
      subtitle: [row.projectId && names.get(row.projectId), row.archived && 'Archived']
        .filter(Boolean).join(' · '),
      archived: row.archived,
      dateLabel: row.updatedAt != null && Number.isFinite(row.updatedAt)
        ? date.format(row.updatedAt) : undefined,
    }));
  });

  protected readonly modeOptions = [
    { value: 'embed', label: 'Embed' },
    { value: 'popup', label: 'Popup' },
    { value: 'sidebar', label: 'Sidebar' },
  ] as const;

  readonly modelOptions = signal<readonly { value: string; label: string }[]>([
    { value: 'gpt-6.2-sol', label: 'gpt-6.2-sol' },
    { value: 'gpt-6.1-terra', label: 'gpt-6.1-terra' },
    { value: 'gpt-6-luna', label: 'gpt-6-luna' },
  ]);

  protected readonly effortOptions = signal<readonly { value: string; label: string }[]>([
    { value: 'default', label: 'model default' },
    { value: 'none',    label: 'none (fast)' },
    { value: 'low',     label: 'low' },
    { value: 'medium',  label: 'medium' },
    { value: 'high',    label: 'high (visible reasoning)' },
  ]);

  protected readonly genUiOptions = signal<readonly { value: string; label: string }[]>([
    { value: 'a2ui',           label: 'A2UI' },
    { value: 'json-render',    label: 'json-render' },
    { value: 'answer-ui', label: 'Answer UI' },
  ]);

  protected readonly themeOptions = signal<readonly { value: string; label: string }[]>([
    { value: 'default-dark',   label: 'Default dark' },
    { value: 'default-light',  label: 'Default light' },
    { value: 'material-dark',  label: 'Material dark' },
    { value: 'material-light', label: 'Material light' },
  ]);

  /** Active thread id. URL is the sole source of truth; seeded from the
   *  URL on construction and kept in sync by `injectThreadRouting` (called
   *  in the constructor). The agent watches this signal via the module-level
   *  `threadIdState` reference in `provideAgent({...})`.
   *
   *  Mode switches that should preserve the active thread go through
   *  `onModeChange`, which navigates to `/<next-mode>/<id>` directly. */
  protected readonly threadIdSignal = threadIdState;

  /** Title of the currently-selected thread, or 'New chat' if none. The
   *  Python graph writes thread.metadata.title from the first user message
   *  via generate_title; threadsSvc surfaces it via threads(). */
  readonly currentThreadTitle = computed(() => {
    const id = this.threadIdSignal();
    if (!id) return 'New chat';
    const thread = this.threadsSvc.threads().find((t) => t.id === id);
    return thread?.title ?? 'New chat';
  });

  protected readonly selectedProjectId = signal<string | null>(
    this.persistence.read('selectedProjectId') ?? null,
  );

  protected readonly projectActions: ProjectActionAdapter = {
    create: async (name) => {
      const r = await this.projectsSvc.create(name);
      this.selectedProjectId.set(r.id);
      this.persistence.write('selectedProjectId', r.id);
      return r;
    },
    rename: (id, name) => this.projectsSvc.rename(id, name),
    delete: async (id) => {
      await this.projectsSvc.delete(id);
      if (this.selectedProjectId() === id) {
        this.selectedProjectId.set(null);
        this.persistence.write('selectedProjectId', null);
      }
    },
  };

  protected readonly threadActions: ThreadActionAdapter = {
    delete: async (id) => {
      await this.threadsSvc.delete(id);
      if (this.threadIdSignal() === id) this.threadIdSignal.set(null);
    },
    rename: (id, title) => this.threadsSvc.rename(id, title),
    archive: async (id) => {
      await this.threadsSvc.archive(id);
      if (this.threadIdSignal() === id) this.threadIdSignal.set(null);
    },
    unarchive: (id) => this.threadsSvc.unarchive(id),
    pin: (id) => this.threadsSvc.pin(id),
    unpin: (id) => this.threadsSvc.unpin(id),
    moveToProject: async (id, projectId) => {
      await this.threadsSvc.moveToProject(id, projectId);
    },
    reorderPinned: (id, beforeId) => this.threadsSvc.reorderPinned(id, beforeId),
  };

  /**
   * Shared agent instance. Its submit adds state.model (and the other knobs)
   * to every submission so the graph picks up the latest selection without a
   * reconnect.
   */
  readonly agent: DemoAgent = (() => {
    // The agent itself is constructed by `provideAgent({...})` in the
    // @Component providers above (thread binding + subagentToolNames live
    // there). That static config can't read component state, so it delegates
    // telemetry to the module-level `telemetrySink` — which we populate here
    // from the injected telemetry service + live model() read, before the
    // agent (and with it the first session) is created.
    telemetrySink = oncePerAgent(
      createCanonicalDemoRuntimeTelemetrySink(this.telemetry, () => this.model()),
    );
    readGenUiMode = () => untracked(() => this.genUiMode());
    const injected = injectAgent(DEMO_AGENT_REF);
    void this.telemetry.capture('tplane:browser_chat_init', { surface: TELEMETRY_SURFACE });
    return withSubmitState(
      injected,
      () => {
        const mode = this.genUiMode();
        return {
          model: this.model(),
          reasoning_effort: this.effort() === 'default' ? null : this.effort(),
          gen_ui_mode: mode,
          ...usedSettings(untracked(() => injected.messages()), mode),
          itinerary: this.itinerary.stops().map((stop) => ({ ...stop })),
        };
      },
      // The record of what this shell asked its own agent for, made as the
      // turn is sent: the mode it carried and the messages already shown.
      (state) => answerUiProvenance.turnSubmitted(
        state.gen_ui_mode,
        untracked(() => injected.messages()).map((message) => message.id),
      ),
    );
  })();

  /**
   * The `[answerUi]` value of every chat surface, in every Gen UI mode:
   * an earlier Answer UI answer stays interactive after the preference
   * moves on. It accepts a message by provenance only; see
   * `answer-ui-provenance.ts`.
   */
  readonly answers = demoAnswerUi(
    (message) => answerUiProvenance.accepts(message, () => this.agent.messages()),
  );

  /** Typed read: proves DemoState flows through DI. Not used at runtime. */
  protected readonly _demoModel: string | null | undefined = this.agent.state()?.model;

  protected onModeChange(next: DemoMode | string): void {
    // Embed can't coexist with App mode (its full-bleed chat covers the
    // map), so selecting Embed while App mode is on turns App mode off.
    // Popup and Sidebar layer over the map, so they leave App mode alone.
    if (next === 'embed' && this.appMode() === 'on') {
      this.appMode.set('off');
      this.persistence.write('appMode', 'off');
    }
    // Preserve the active thread across mode switches: /embed/abc →
    // /popup/abc keeps the conversation visible in the new chrome.
    // Preserve query params so knob state survives the mode hop.
    const id = this.threadIdSignal();
    void this.router.navigate(
      id ? ['/', next, id] : ['/', next],
      { queryParamsHandling: 'preserve' },
    );
  }

  /**
   * Toggle App mode. Enabling it needs a background area for the map —
   * embed has none, so it coerces to the sidebar cockpit; popup/sidebar
   * keep their current presentation. Unlike ag-ui-shell (which has a
   * knob→URL effect that resolves routing), demo-shell is URL-as-truth,
   * so this handler both navigates AND writes `appmode` to the query
   * itself (merging so knob params survive).
   */
  onAppModeChange(v: 'on' | 'off'): void {
    this.persistence.write('appMode', v);
    if (v === 'on' && this.mode() === 'embed') {
      // Navigate to the sidebar cockpit first (preserving query so the
      // active thread + knobs survive), then flip the signal + stamp
      // appmode=on into the URL.
      const id = this.threadIdSignal();
      void this.router
        .navigate(id ? ['/', 'sidebar', id] : ['/', 'sidebar'], {
          queryParamsHandling: 'preserve',
        })
        .then(() => {
          this.appMode.set('on');
          void this.router.navigate([], {
            queryParams: { appmode: 'on' },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        });
      return;
    }
    // popup/sidebar (or turning off): keep the current route, just update
    // the appmode query param. 'off' → null drops it from the URL.
    this.appMode.set(v);
    void this.router.navigate([], {
      queryParams: { appmode: v === 'off' ? null : 'on' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Build the full knob → URL-value mapping. Default values become
   *  null so Angular's router drops them from the resulting URL when
   *  used with queryParamsHandling: 'merge'. */
  private buildQueryParams(): Record<string, string | null> {
    return {
      model:   this.model()             === 'gpt-6.2-sol'      ? null : this.model(),
      effort:  this.effort()            === 'default'       ? null : this.effort(),
      genui:   this.genUiMode()         === 'a2ui'          ? null : this.genUiMode(),
      theme:   this.theme()             === 'default-dark'  ? null : this.theme(),
      color:   this.colorScheme()       === 'dark'          ? null : this.colorScheme(),
      project: this.selectedProjectId() ?? null,
    };
  }

  /** Signal → URL bridge for agent knobs. Called by each knob handler
   *  after it sets its signal + persistence. Uses queryParamsHandling:
   *  'merge' + replaceUrl so dropdown clicks don't pollute history. */
  private writeKnobsToUrl(): void {
    void this.router.navigate([], {
      queryParams: this.buildQueryParams(),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** URL → signal bridge for agent knobs. Fires on every NavigationEnd
   *  via the constructor effect. Sets each knob signal to its URL value
   *  iff present and different. NEVER writes to persistence — that's
   *  the "ephemeral hydration" contract: shared links override signals
   *  but don't clobber a recipient's localStorage. Explicit user
   *  actions (onModelChange etc.) still persist via persistence.write.
   *
   *  Explicit per-knob blocks (not a typed loop) because `colorScheme`
   *  is constrained to `'light' | 'dark'` — a generic loop would need
   *  ugly casts or runtime any. */
  private hydrateFromQuery(): void {
    const params = new URL(this.router.url, 'http://x').searchParams;

    // A link can name a value the pickers no longer offer, such as a retired
    // model; it falls back to the current value, as a stored one does.
    const offered = (key: PaletteKey, name: string) => {
      const value = currentPaletteValue(key, params.get(name));
      return value !== null && isOfferedPaletteValue(key, value) ? value : null;
    };

    const model = offered('model', 'model');
    if (model !== null && model !== this.model()) this.model.set(model);

    const effort = offered('effort', 'effort');
    if (effort !== null && effort !== this.effort()) this.effort.set(effort);

    const genui = offered('genUiMode', 'genui');
    if (genui !== null && genui !== this.genUiMode()) this.genUiMode.set(genui);

    const theme = offered('theme', 'theme');
    if (theme !== null && theme !== this.theme()) this.theme.set(theme);

    const color = params.get('color');
    // A default preset implies its page scheme unless the URL explicitly
    // supplies color. Hydration changes signals only, never saved preferences.
    const scheme = color === 'light' || color === 'dark' ? color
      : theme === 'default-light' ? 'light'
      : theme === 'default-dark' ? 'dark' : null;
    if (scheme !== null && scheme !== this.colorScheme()) {
      this.colorScheme.set(scheme);
    }

    const project = params.get('project');
    if (project !== null && project !== this.selectedProjectId()) {
      this.selectedProjectId.set(project);
    }
  }

  onModelChange(next: string): void {
    this.model.set(next);
    this.persistence.write('model', next);
    this.writeKnobsToUrl();
  }

  protected onEffortChange(next: string): void {
    this.effort.set(next);
    this.persistence.write('effort', next);
    this.writeKnobsToUrl();
  }

  protected onGenUiModeChange(next: string): void {
    this.genUiMode.set(next);
    this.persistence.write('genUiMode', next);
    this.writeKnobsToUrl();
  }

  protected onThemeChange(next: string): void {
    this.theme.set(next);
    this.persistence.write('theme', next);
    if (next === 'default-light' || next === 'default-dark') {
      const scheme = next === 'default-light' ? 'light' : 'dark';
      this.colorScheme.set(scheme);
      this.persistence.write('colorScheme', scheme);
    }
    this.writeKnobsToUrl();
  }

  protected onColorSchemeChange(next: 'light' | 'dark' | string): void {
    if (next !== 'light' && next !== 'dark') return;
    this.colorScheme.set(next);
    this.persistence.write('colorScheme', next);
    if (this.theme() === 'default-light' || this.theme() === 'default-dark') {
      const theme = next === 'light' ? 'default-light' : 'default-dark';
      this.theme.set(theme);
      this.persistence.write('theme', theme);
    }
    this.writeKnobsToUrl();
  }

  protected onSidenavOpenChange(next: boolean): void {
    this.drawerOpen.set(next);
  }

  protected toggleSidenav(): void {
    this.onSidenavOpenChange(!this.drawerOpen());
  }

  protected onSidenavModeChange(next: ChatSidenavMode): void {
    // Drawer is viewport-driven; ignore user attempts to set it directly.
    if (next === 'drawer') return;
    this.storedDesktopMode.set(next);
    this.persistence.write('sidenavMode', next);
  }

  /** Switch to an existing thread selected from the threads panel. */
  protected onThreadSelected(threadId: string): void {
    this.threadIdSignal.set(threadId);
  }

  protected onProjectSelected(projectId: string): void {
    this.selectedProjectId.set(projectId);
    this.persistence.write('selectedProjectId', projectId);
    this.writeKnobsToUrl();
  }

  protected onSearchSelect(threadId: string): void {
    this.onThreadSelected(threadId);
    this.drawerOpen.set(false);
    this.paletteOpen.set(false);
    this.searchQuery.set('');
  }

  protected onSearchOpened(): void {
    if (this.paletteOpen()) return;
    // Safari does not focus clicked buttons. In the modal drawer, always
    // return to Search rather than whichever navigation element kept focus.
    this.searchOpener = this.drawerModalOpen()
      ? this.host.querySelector<HTMLElement>('chat-sidenav [aria-label="Search conversations"]')
      : this.document.activeElement as HTMLElement | null;
    this.searchQuery.set('');
    this.paletteOpen.set(true);
  }

  /** Create a new thread via the backend and switch to it. */
  protected async onNewThread(): Promise<void> {
    const sel = this.selectedProjectId();
    const id = await this.threadsSvc.create(sel ? { projectId: sel } : {});
    if (id) this.threadIdSignal.set(id);
  }

  /**
   * Translates the four-action vocabulary from chat-interrupt-panel
   * into the answer `agent.resume()` sends. Phase 3A demo affordance:
   * window.prompt() for `edit` and `respond`. A production app would
   * inline a textarea editor.
   */
  async onInterruptAction(action: InterruptAction): Promise<void> {
    const interrupt = this.agent.interrupts()[0];
    if (!interrupt) return;

    let resume: string;
    switch (action) {
      case 'accept':
        resume = 'approved';
        break;
      case 'edit': {
        const reason = (interrupt.value as { reason?: string })?.reason ?? '';
        const edited = window.prompt(
          `Edit your response (current proposal: "${reason}"):`,
          'approved',
        );
        if (edited == null) return;
        resume = edited;
        break;
      }
      case 'respond': {
        const text = window.prompt('Respond to the agent:', '');
        if (text == null) return;
        resume = text;
        break;
      }
      case 'ignore':
        resume = 'denied';
        break;
    }

    await this.agent.resume([
      { interruptId: interrupt.id, status: 'resolved', value: resume },
    ]);
  }
}
