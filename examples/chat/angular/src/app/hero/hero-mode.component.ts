import { a2uiRenderer, a2uiRendererCapabilities } from '@threadplane/angular/a2ui';
import { experimentalFoundation } from '@threadplane/angular/a2ui/foundation';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  afterNextRender,
  computed,
  inject,
  signal,
  type Provider,
  type WritableSignal,
} from '@angular/core';
import {
  ChatComponent,
  ChatApprovalCardComponent,
  type ChatApprovalAction,
} from '@threadplane/angular/chat';
import { injectAgent, provideAgent } from '@threadplane/angular';
import { FetchStreamTransport, type LangGraphClientOptions } from '@threadplane/langgraph';
import { environment } from '../../environments/environment';
import { demoViews } from '../demo-views';
import type { DemoAgent } from '../shell/agent-ref';
import { createDemoSession } from '../shell/demo-session';
import { WelcomeSuggestionsComponent } from '../modes/welcome-suggestions.component';
import { HERO_LIVE_REF, HERO_REPLAY_REF } from './hero-agent-refs';
import { browserHeroBridge, type HeroBridge } from './hero-bridge';
import { HeroCursorComponent } from './hero-cursor.component';
import {
  composerOf,
  cursorPointFor,
  pressButton,
  sendButtonOf,
  acceptButtonOf,
  typeIntoTextarea,
} from './hero-dom-host';
import { HeroRecordingTransport } from './hero-recording.transport';
import { HeroReplayTransport } from './hero-replay.transport';
import {
  CURSOR_MOVE_MS,
  HeroScriptRunner,
  TYPE_DELAY_MS,
  type CursorTarget,
  type HeroScriptHost,
} from './hero-script';

const heroFoundation = experimentalFoundation();

export type HeroModeKind = 'replay' | 'live';

/**
 * The embed handshake is a race the frame cannot win on its own. The parent
 * posts `{ visible: true }` on the iframe's `load` event, but this component
 * only registers its `message` listener inside `boot()` — after the lazy route
 * chunk has loaded and Angular has rendered — so that single post can land
 * before anyone is listening and be lost forever. Rather than trusting one
 * message, a frame that has not yet heard from its embedder keeps announcing
 * `ready`; the parent answers every announcement with the current visibility.
 */
export const HERO_READY_ANNOUNCE_MS = 500;
export const HERO_READY_ANNOUNCE_MAX_MS = 10_000;

function isEmbedded(): boolean {
  return typeof window !== 'undefined' && window.parent !== window;
}

/**
 * The live agent's thread id, held per component instance (NOT at module
 * scope): a second visit to /hero must start a genuinely new thread, which is
 * what the "new thread" pill promises.
 */
const HERO_LIVE_THREAD_ID = new InjectionToken<WritableSignal<string | null>>('HERO_LIVE_THREAD_ID');

function isRecordMode(): boolean {
  if (environment.production || typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('record') === '1';
}

/**
 * `?replay=only` is the opt-in for third-party embeds: the frame plays the
 * recorded run and never offers — or falls back to — the live agent. Record
 * mode wins, since it exists to drive the live agent.
 */
export function isReplayOnly(): boolean {
  if (isRecordMode() || typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('replay') === 'only';
}

/**
 * The hero needs two live-at-once agents. Each `provideAgent(ref, …)` call
 * builds its own agent under its own ref, so both sit in this one providers
 * array and are injected by ref. Both use the demo's session options
 * (`createDemoSession`): the same transcript filter the shell applies, which
 * the replay agent needs too — the recording carries the same events the live
 * run did.
 */
function heroProviders(replay?: HeroReplayTransport): Provider[] {
  return [
    // useFactory, not useValue: this array is built once at decorator time, so
    // a `new HeroReplayTransport()` here would be a module singleton and would
    // carry its runIndex across route re-entries.
    { provide: HeroReplayTransport, useFactory: () => replay ?? new HeroReplayTransport() },
    { provide: HERO_LIVE_THREAD_ID, useFactory: () => signal<string | null>(null) },
    provideAgent(HERO_REPLAY_REF, () => {
      const transport = inject(HeroReplayTransport);
      return {
        createSession: async (context) =>
          createDemoSession(context, {
            assistantId: 'hero-replay',
            transport,
            a2uiRendererCapabilities: a2uiRendererCapabilities(heroFoundation),
          }),
      };
    }),
    provideAgent(HERO_LIVE_REF, () => {
      const liveThreadId = inject(HERO_LIVE_THREAD_ID);
      // One recorder for the component, not one per session: the recording
      // spans every run the walkthrough drives.
      let recorder: HeroRecordingTransport | undefined;
      return {
        threadId: liveThreadId,
        onThreadId: (id: string) => liveThreadId.set(id),
        createSession: async (context) => {
          if (isRecordMode()) {
            recorder ??= new HeroRecordingTransport(
              new FetchStreamTransport(
                environment.langGraphApiUrl,
                undefined,
                context.clientOptions as LangGraphClientOptions | undefined,
              ),
            );
          }
          return createDemoSession(context, {
            // At most one render per frame while tokens stream.
            throttle: 16,
            a2uiRendererCapabilities: a2uiRendererCapabilities(heroFoundation),
            ...(recorder ? { transport: recorder } : {}),
          });
        },
      };
    }),
  ];
}

@Component({
  selector: 'hero-mode',
  standalone: true,
  imports: [ChatComponent, ChatApprovalCardComponent, WelcomeSuggestionsComponent, HeroCursorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: heroProviders(),
  template: `
    <div class="hero" [attr.data-mode]="mode()" [attr.data-replay-only]="replayOnly || null">
      <div class="hero__bar">
        <span class="hero__url">demo.threadplane.ai</span>
        <span class="hero__pill" data-hero-pill [attr.data-live]="mode() === 'live'">
          <span class="hero__dot" aria-hidden="true"></span>
          @if (mode() === 'live') {
            Live · LangGraph · new thread
          } @else {
            Replaying a recorded LangGraph run
          }
        </span>
      </div>
      <div class="hero__surface" data-hero-surface (pointerdown)="takeControl()" (focusin)="onFocusIn($event)">
        @if (mode() === 'live') {
          <p class="hero__banner" data-hero-banner role="status">
            You are live on a new LangGraph thread. The walkthrough was a recording.
            <button type="button" class="hero__link" data-hero-replay (click)="replay($event)">
              Replay walkthrough
            </button>
          </p>
        }
        <chat [agent]="activeAgent()" [views]="catalog" [a2ui]="a2ui">
          @if (mode() === 'live') {
            <welcome-suggestions chatWelcomeSuggestions (selected)="sendLive($event)" />
          }
        </chat>
        <hero-cursor [x]="cursorX()" [y]="cursorY()" [visible]="cursorVisible() && !hasInterrupt()" [pressed]="cursorPressed()" />
      </div>
      <!-- A modal focuses Cancel on open. Keep it outside the takeover surface. -->
      @if (approval(); as pending) {
        <chat-approval-card
          [agent]="activeAgent()"
          presentation="dialog"
          [title]="pending.backups.length ? 'Delete database backups?' : 'Approval required'"
          [destructive]="pending.backups.length > 0"
          [approveLabel]="pending.backups.length ? 'Delete ' + pending.backups.length + (pending.backups.length === 1 ? ' backup' : ' backups') : 'Approve'"
          (action)="onApproval($event)"
        >
          <ng-template #body>
            @if (pending.backups.length) {
              <p class="hero__summary">{{ pending.summary }}</p>
              <ul class="hero__backups">
                @for (id of pending.backups; track id) { <li><code>{{ id }}</code></li> }
              </ul>
            } @else {
              {{ pending.summary }}
            }
            <!-- The browser's top layer covers the main scripted cursor. -->
            <hero-cursor [x]="dialogX()" [y]="dialogY()" [visible]="dialogCursor()" [pressed]="cursorPressed()" />
          </ng-template>
        </chat-approval-card>
      }
      @if (mode() === 'replay' && !replayOnly) {
        <button type="button" class="hero__take" data-hero-take-control (click)="takeControl()">
          Take control ↗
        </button>
      }
    </div>
  `,
  styles: [
    `
      :host { display: block; height: 100%; }
      .hero { position: relative; display: flex; flex-direction: column; height: 100%; }
      .hero__bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 12px; font: 12px/1.3 system-ui, sans-serif; border-bottom: 1px solid rgba(128,128,128,.25); }
      .hero__url { opacity: .6; }
      .hero__pill { display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: 999px; border: 1px solid currentColor; color: #f0bb6a; }
      .hero__pill[data-live='true'] { color: #80d7ac; }
      :host-context([data-color-scheme="light"]) .hero__pill { color: #89510c; }
      :host-context([data-color-scheme="light"]) .hero__pill[data-live='true'] { color: #2f6f4f; }
      @media (max-width: 480px) {
        .hero__url { display: none; }
        .hero__bar { justify-content: center; }
      }
      .hero__dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .hero__surface { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
      .hero__surface > chat { flex: 1; min-height: 0; }
      .hero[data-replay-only] .hero__surface { pointer-events: none; }
      .hero__summary { margin: 0 0 12px; }
      .hero__backups { list-style: none; margin: 0; padding: 0; border: 1px solid var(--tplane-chat-separator); border-radius: var(--tplane-chat-radius-card); }
      .hero__backups li { padding: 8px 12px; font-size: 13px; }
      .hero__backups li + li { border-top: 1px solid var(--tplane-chat-separator); }
      .hero__banner { margin: 0; padding: 8px 12px; font: 13px/1.4 system-ui, sans-serif; background: rgba(47,111,79,.08); border-bottom: 1px solid rgba(47,111,79,.3); }
      .hero__link { margin-left: 8px; background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; }
      /* In normal flow, NOT absolutely positioned: floating it over the surface
         put it on top of the streaming answer at 768px and on top of the empty
         welcome copy at 390px, and it half-covered the composer's send button. */
      .hero__take { flex: none; align-self: center; margin: 8px 12px 12px; padding: 8px 14px; border-radius: 999px; border: 0; background: var(--demo-page-text); color: var(--demo-page-bg); font: 600 13px/1 system-ui, sans-serif; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
      .hero__take:focus-visible, .hero__link:focus-visible { outline: 2px solid var(--demo-page-text); outline-offset: 3px; }
      @media (forced-colors: active) {
        .hero__take, .hero__link { border: 1px solid ButtonText; }
        .hero__take:focus-visible, .hero__link:focus-visible { outline-color: Highlight; }
      }
    `,
  ],
})
export class HeroMode implements HeroScriptHost {
  /**
   * TEST SEAM. The spec substitutes a preloaded replay transport through this
   * so it never reaches the network for `/hero-replay.json`.
   */
  static providersForTest(replay?: HeroReplayTransport): Provider[] {
    return heroProviders(replay);
  }

  /**
   * TEST SEAM. Specs that only assert on markup would otherwise start a real
   * walkthrough with real timers on `afterNextRender`.
   */
  static autoBoot = true;
  static disableAutoBootForTests(): void {
    HeroMode.autoBoot = false;
  }
  static enableAutoBoot(): void {
    HeroMode.autoBoot = true;
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly replayTransport = inject(HeroReplayTransport);
  private readonly liveThreadId = inject(HERO_LIVE_THREAD_ID);
  private readonly replayAgent = injectAgent(HERO_REPLAY_REF);
  private readonly liveAgent = injectAgent(HERO_LIVE_REF);

  /** Read once: the query string cannot change under a mounted frame. */
  readonly replayOnly = isReplayOnly();
  readonly mode = signal<HeroModeKind>(isRecordMode() ? 'live' : 'replay');
  readonly activeAgent = computed<DemoAgent>(() =>
    this.mode() === 'live' ? this.liveAgent : this.replayAgent,
  );
  protected readonly catalog = demoViews();
  protected readonly a2ui = a2uiRenderer({ catalog: this.catalog, ...heroFoundation });
  protected readonly dialogCursor = signal(false);
  protected readonly dialogX = signal(0);
  protected readonly dialogY = signal(0);
  protected readonly approval = computed(() => {
    const pending = this.activeAgent().interrupts()[0];
    if (!pending) return null;
    const request = pending.value as { reason?: string; ids?: string[]; total_gb?: number } | undefined;
    const reason = request?.reason ?? pending.message ?? String(pending.value);
    // Only the demo's delete_backups tool provides the inventory and byte total.
    const size = request?.total_gb;
    const backups = typeof size === 'number' && Array.isArray(request?.ids) ? request.ids : [];
    return {
      backups,
      summary: backups.length ? `Permanently remove ${size} GB from storage.` : reason,
    };
  });
  readonly cursorX = signal(0);
  readonly cursorY = signal(0);
  readonly cursorVisible = signal(false);
  readonly cursorPressed = signal(false);

  /** TEST SEAM. Replaced by the spec; browser bridge by default. */
  bridge: HeroBridge =
    typeof window === 'undefined'
      ? { postState: () => undefined, onVisibility: () => () => undefined }
      : browserHeroBridge();
  /** TEST SEAM. Overridable the same way `bridge` is, instead of mocking matchMedia globally. */
  reducedMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  private runner: HeroScriptRunner | null = null;

  /**
   * Two INDEPENDENT visibility sources, ANDed. Collapsing them into one field
   * makes `document.hidden` latch: once a tab-away pauses the hero it can
   * never resume, because the resume reads the field it just cleared.
   */
  private readonly embedVisible = signal(false);
  private readonly docVisible = signal(typeof document === 'undefined' ? true : !document.hidden);
  readonly visible = computed(() => this.embedVisible() && this.docVisible());

  /**
   * True while a host action (typing, sending, accepting) is driving the DOM.
   * `ChatInputComponent.onSubmit()` refocuses the textarea on a
   * `requestAnimationFrame` after a click, which would otherwise fire our
   * `focusin` takeover and make the walkthrough take control of itself on its
   * very first send.
   */
  private scriptDriving = false;

  /** Set by the FIRST visibility message; ends the `ready` re-announcements. */
  private embedderAnswered = false;
  private readyAnnounce: ReturnType<typeof setInterval> | null = null;

  constructor() {
    afterNextRender(() => {
      if (HeroMode.autoBoot) void this.boot();
    });
    this.destroyRef.onDestroy(() => this.runner?.stop());
    this.destroyRef.onDestroy(() => this.stopAnnouncingReady());
  }

  /** Public so a spec can boot explicitly with `autoBoot` disabled. */
  async boot(): Promise<void> {
    try {
      const off = this.bridge.onVisibility((visible, theme) => {
        if (theme) {
          // The hero route bypasses DemoShell. Keep its three theme selectors
          // in sync without changing the visitor's saved demo preferences.
          const root = document.documentElement;
          root.setAttribute('data-color-scheme', theme);
          root.setAttribute('data-threadplane-chat-theme', theme);
          root.setAttribute('data-theme', `default-${theme}`);
        }
        this.setEmbedVisible(visible);
      });
      this.destroyRef.onDestroy(off);
      const onDocVis = () => {
        this.docVisible.set(!document.hidden);
        this.applyVisibility();
      };
      document.addEventListener('visibilitychange', onDocVis);
      this.destroyRef.onDestroy(() => document.removeEventListener('visibilitychange', onDocVis));
      // A re-entered route gets a fresh injector but the transport may be a
      // spec-supplied instance; either way the walkthrough starts from run 0.
      this.replayTransport.reset();

      // In record mode the fixture is the artifact being produced, so there is
      // nothing to await — the script drives the LIVE agent from the start.
      if (isRecordMode()) {
        this.announceReady();
        this.startWhenUnembedded();
        return;
      }

      try {
        await this.replayTransport.ready();
      } catch (err) {
        if (this.replayOnly) {
          console.error('hero recording unavailable; replay-only, so not going live', err);
          this.announceReady();
          return;
        }
        console.error('hero recording unavailable; staying live', err);
        this.mode.set('live');
        this.announceReady();
        return;
      }
      this.announceReady();
      this.startWhenUnembedded();
    } catch (err) {
      if (this.replayOnly) {
        console.error('hero boot failed; replay-only, so not going live', err);
        return;
      }
      console.error('hero boot failed; staying live', err);
      this.mode.set('live');
    }
  }

  /** Opened directly (or in record mode): no embedder will drive visibility. */
  private startWhenUnembedded(): void {
    if (typeof window !== 'undefined' && window.parent === window) this.setEmbedVisible(true);
    this.startRunner();
  }

  private startRunner(): void {
    this.runner?.stop();
    this.runner = new HeroScriptRunner(this);
    this.runner.setVisible(this.visible());
    this.bridge.postState(this.visible() ? 'scripted' : 'paused');
    if (isRecordMode()) void this.runner.start();
    else void this.runner.loop();
  }

  /**
   * Posts `ready`, then — while embedded and still unanswered — keeps posting
   * it so a parent that missed the first exchange still learns the frame is up
   * and re-sends its visibility. Capped, because a page that is genuinely not
   * listening (an embedder that never implements the protocol) should not have
   * this frame talking to it forever.
   */
  private announceReady(): void {
    this.bridge.postState('ready');
    this.stopAnnouncingReady();
    if (this.embedderAnswered || !isEmbedded()) return;
    const deadline = Date.now() + HERO_READY_ANNOUNCE_MAX_MS;
    this.readyAnnounce = setInterval(() => {
      if (this.embedderAnswered || Date.now() >= deadline) {
        this.stopAnnouncingReady();
        return;
      }
      this.bridge.postState('ready');
    }, HERO_READY_ANNOUNCE_MS);
  }

  private stopAnnouncingReady(): void {
    if (this.readyAnnounce === null) return;
    clearInterval(this.readyAnnounce);
    this.readyAnnounce = null;
  }

  private setEmbedVisible(v: boolean): void {
    // Any visibility message — true or false — proves the embedder is on the
    // other end of the handshake, so the announcements have done their job.
    this.embedderAnswered = true;
    this.stopAnnouncingReady();
    this.embedVisible.set(v);
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const v = this.visible();
    this.runner?.setVisible(v);
    if (this.mode() === 'replay' && this.runner) this.bridge.postState(v ? 'scripted' : 'paused');
  }

  /**
   * Focus moving into the surface is a takeover signal — unless WE moved it.
   * Pointerdown and the pill are never gated: a real click must always win.
   */
  onFocusIn(event?: FocusEvent): void {
    if (this.replayOnly) {
      // pointer-events: none stops clicks, but Tab can still reach the
      // composer; a visitor's keystrokes must not land in the recorded run.
      // Checked before `scriptDriving` (a visitor can Tab in mid-typing), and
      // blurring the composer's own post-submit refocus is harmless here.
      (event?.target as HTMLElement | null)?.blur?.();
      return;
    }
    if (this.scriptDriving) return;
    this.takeControl();
  }

  takeControl(): void {
    if (this.replayOnly || this.mode() === 'live') return;
    this.runner?.stop();
    this.runner = null;
    Promise.resolve(this.replayAgent.stop()).catch((err: unknown) =>
      console.warn('[hero] replay stop failed', err),
    );
    this.clearComposer();
    this.cursorVisible.set(false);
    this.liveThreadId.set(null);
    this.mode.set('live');
    this.bridge.postState('live');
  }

  /**
   * A takeover mid-script can land while the walkthrough has half-typed a
   * prompt into the composer. Left alone, that text survives the swap to the
   * live agent and looks like the visitor's own (unsent) words.
   */
  private clearComposer(): void {
    const textarea = composerOf(this.surface());
    if (!textarea) return;
    textarea.value = '';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  replay(event?: Event): void {
    event?.stopPropagation();
    this.mode.set('replay');
    this.bridge.postState('replay');
    void this.restartReplay().then(() => this.startRunner());
  }

  protected sendLive(text: string): void {
    if (this.replayOnly) return;
    void this.liveAgent.submit({ message: text });
  }

  protected async onApproval(action: ChatApprovalAction): Promise<void> {
    const agent = this.activeAgent();
    const interrupt = agent.interrupts()[0];
    if (!interrupt) return;
    this.dialogCursor.set(false);
    if (this.mode() === 'replay' && action === 'cancel') {
      // The recording has no declined branch. Never play its success after Cancel.
      if (this.replayOnly) {
        this.runner?.stop();
        await this.restartReplay();
        this.startRunner();
      } else {
        this.takeControl();
      }
      return;
    }
    await agent.resume([{
      interruptId: interrupt.id,
      status: 'resolved',
      value: action === 'approve' ? 'approved' : 'denied',
    }]);
  }

  // ── HeroScriptHost ────────────────────────────────────────────────────────

  async typeInto(text: string): Promise<void> {
    // Deliberately does NOT focus the textarea: that would trip the takeover.
    await this.driving(async () => {
      // Reduced motion writes the whole prompt in one tick. The reading pause
      // that used to be bolted on here for that case is now the runner's
      // HOLD_AFTER_TYPING_MS, which EVERY visitor gets — one beat, one number,
      // and no second pacing system hiding inside the host.
      await typeIntoTextarea(composerOf(this.surface()), text, TYPE_DELAY_MS, this.reducedMotion);
    });
  }

  async send(): Promise<void> {
    await this.driving(async () => {
      await this.pressWithCursor(sendButtonOf(this.surface()));
    });
  }

  async acceptInterrupt(): Promise<void> {
    await this.driving(() => this.pressWithCursor(acceptButtonOf(this.host.nativeElement)));
  }

  async moveCursor(target: CursorTarget): Promise<void> {
    const root = this.surface();
    const el = target === 'composer' ? composerOf(root)
      : target === 'send' ? sendButtonOf(root) : acceptButtonOf(this.host.nativeElement);
    if (target === 'accept') {
      const dialog = el?.closest('dialog');
      if (!dialog) return;
      const local = cursorPointFor(dialog, el);
      if (!local) return;
      this.dialogX.set(local.x);
      this.dialogY.set(local.y);
      this.dialogCursor.set(true);
    }
    const point = cursorPointFor(root, el);
    if (!point) return;
    this.cursorX.set(point.x);
    this.cursorY.set(point.y);
    this.cursorVisible.set(true);
    // The same hold either way. Reduced motion loses the glide — the CSS
    // transition is off, so the cursor jumps — but the beat is "the pointer
    // deliberately went there", and the hold is what makes that legible with
    // or without the animation.
    await sleep(CURSOR_MOVE_MS);
  }

  hasInterrupt(): boolean {
    return !!this.activeAgent().interrupts().length;
  }

  isRunning(): boolean {
    return this.activeAgent().status() === 'running';
  }

  async restartReplay(): Promise<void> {
    this.replayTransport.reset();
    this.replayAgent.switchThread(null);
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /**
   * Marks the window in which focus moves are ours. The flag clears a
   * macrotask AND a frame later, so the composer's post-submit
   * `requestAnimationFrame(() => textarea.focus())` still lands inside it.
   */
  private async driving(fn: () => Promise<void>): Promise<void> {
    this.scriptDriving = true;
    try {
      await fn();
    } finally {
      await sleep(0);
      await nextFrame();
      this.scriptDriving = false;
    }
  }

  private async pressWithCursor(el: HTMLButtonElement | null): Promise<void> {
    if (!el) return;
    this.cursorPressed.set(true);
    await sleep(this.reducedMotion ? 0 : 120);
    pressButton(el);
    this.cursorPressed.set(false);
  }

  private surface(): HTMLElement {
    return this.host.nativeElement.querySelector('[data-hero-surface]') as HTMLElement;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function nextFrame(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return Promise.resolve();
  return new Promise((r) => requestAnimationFrame(() => r()));
}
