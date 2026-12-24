import {
  afterEveryRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  isDevMode,
  linkedSignal,
  OnInit,
  reflectComponentType,
  runInInjectionContext,
  viewChildren,
  type DestroyableInjector,
  type Signal,
  type Type,
} from '@angular/core';
import { DOCUMENT, NgComponentOutlet } from '@angular/common';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Keep the postinstall module external through ng-packagr.
import { installationToken } from '#development-install';
declare const ngDevMode: boolean;
import { ɵRENDER_COLLECTION_POLICY as RENDER_COLLECTION_POLICY, ɵRENDER_TELEMETRY as RENDER_TELEMETRY } from '@threadplane/angular/render/registry';
import { THREADPLANE_PACKAGE_VERSION as packageVersion } from './package-version';
import {
  DEFAULT_MAX_ACTION_STEPS,
  evaluateVisibility,
  resolveBindings,
  resolveElementProps,
  resolveRepeatItemStatePath,
  resolveRepeatStatePath,
} from '@json-render/core';
import type {
  ActionConfirm,
  ActionOnSuccess,
  Spec,
  UIElement,
} from '@json-render/core';

import { RENDER_CONTEXT } from './contexts/render-context';
import { RENDER_HOST, type RenderHost } from '@threadplane/angular/render/registry';
import { REPEAT_SCOPE } from './contexts/repeat-scope';
import type { RepeatScope } from './contexts/repeat-scope';
import { buildPropResolutionContext } from './internals/prop-signal';
import { isElementReady } from './internals/element-readiness';
import { handlerPromise } from './internals/handler-result';
import type { AngularComponentRenderer, NormalizedEntry } from '@threadplane/angular/render/registry';
import { ɵelementDevtoolsState as elementDevtoolsState, ɵRENDER_DEVTOOLS_TRACKER as RENDER_DEVTOOLS_TRACKER } from '@threadplane/angular/render/registry';

/** Cache of declared input names per component class. NgComponentOutlet
 * passes every key in its `inputs` prop to the target; Angular dev mode
 * raises NG0303 for any input the component doesn't declare. We strip
 * undeclared keys before mounting so simple view components (`StatCard`,
 * `Container`, etc.) don't get spammed with framework-only inputs
 * (`bindings`, `emit`, `loading`, `childKeys`, `slotKeys`, `spec`) they ignore. */
/** `null` means reflection failed (likely uncompiled / non-component) — in
 * that case we pass inputs through unmodified rather than swallow them.
 * An empty Set means the component genuinely declares zero inputs (e.g. a
 * pure presentational fallback) and ALL keys should be dropped. */
const declaredInputsCache = new WeakMap<Type<unknown>, Set<string> | null>();
function getDeclaredInputs(cls: Type<unknown>): Set<string> | null {
  if (declaredInputsCache.has(cls)) return declaredInputsCache.get(cls)!;
  const meta = reflectComponentType(cls);
  const result = meta ? new Set<string>(meta.inputs.map(i => i.templateName)) : null;
  declaredInputsCache.set(cls, result);
  return result;
}
function filterInputsForClass(
  cls: Type<unknown> | null,
  inputs: Record<string, unknown>,
): Record<string, unknown> {
  if (!cls) return inputs;
  const declared = getDeclaredInputs(cls);
  if (declared === null) return inputs;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (declared.has(k)) out[k] = v;
  }
  return out;
}

/** Anything carrying a callable `preventDefault` — a DOM `Event`, or a wrapper
 * a view component chose to hand to `emit`. */
function isEventLike(value: unknown): value is { preventDefault: () => void } {
  return (
    value != null &&
    typeof value === 'object' &&
    typeof (value as { preventDefault?: unknown }).preventDefault === 'function'
  );
}

/** Honors `ActionBinding.preventDefault`. The payload a component passes to
 * `emit(event, payload)` is typed as a record, but in practice it is either
 * the DOM event itself or a record carrying it under `event`. */
function preventDefaultOn(payload: unknown): void {
  if (isEventLike(payload)) {
    payload.preventDefault();
    return;
  }
  const nested = (payload as Record<string, unknown> | undefined)?.['event'];
  if (isEventLike(nested)) nested.preventDefault();
}

/** What an element without a telemetry bridge collects: nothing. */
const nothing = (): void => undefined;
const NO_DEVELOPMENT_RUNTIME = { touch: nothing, milestone: nothing, dispose: nothing };

/**
 * Recursive element renderer.
 *
 * For each element key it:
 * 1. Looks up the UIElement from spec.elements
 * 2. Resolves the component class from the registry
 * 3. Evaluates visibility
 * 4. Resolves prop expressions and bindings
 * 5. Renders via NgComponentOutlet with resolved inputs
 *
 * For elements with `repeat`, it iterates over the state array,
 * creating a child Injector with RepeatScope for each item.
 */
@Component({
  selector: 'render-element',
  standalone: true,
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: RENDER_HOST, useFactory: (el: RenderElementComponent) => el.host, deps: [RenderElementComponent] },
  ],
  template: `
    @if (!element()?.repeat) {
      @if (visible()) {
        <ng-container
          *ngComponentOutlet="mountClass(); inputs: filteredResolvedInputs(); injector: parentInjector"
        />
      }
    } @else {
      @for (repeatInjector of repeatInjectors(); track $index) {
        @if (repeatVisible()[$index]) {
          <ng-container
            *ngComponentOutlet="
              repeatMountClasses()[$index];
              inputs: filteredRepeatInputs()[$index];
              injector: repeatInjector
            "
          />
        }
      }
    }
  `,
})
export class RenderElementComponent implements OnInit {
  readonly elementKey = input.required<string>();
  readonly spec = input.required<Spec>();

  private readonly ctx = inject(RENDER_CONTEXT);
  private readonly repeatScope = inject(REPEAT_SCOPE, { optional: true });
  readonly parentInjector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly collectionPolicy = inject(RENDER_COLLECTION_POLICY, { optional: true });
  private readonly outlets = viewChildren(NgComponentOutlet);
  private readonly observedInstances = new WeakSet<object>();
  private readonly devtoolsTracker = inject(RENDER_DEVTOOLS_TRACKER, { optional: true });
  // The spec host's bridge to telemetry; without one the element collects
  // nothing. The renderer never imports telemetry itself (see RENDER_TELEMETRY).
  private readonly development = inject(RENDER_TELEMETRY, { optional: true })?.createRuntime({
    integration: 'render', packageName: '@threadplane/angular', packageVersion,
    installationToken: (typeof ngDevMode === 'undefined' || ngDevMode) && isDevMode() ? installationToken : null,
    enabled: () => this.collectionPolicy?.() ?? true,
  }) ?? NO_DEVELOPMENT_RUNTIME;

  private destroyed = false;

  constructor() {
    // Development only, and only under a <render-spec> whose devtools hook is
    // on: report this instance's state from the signals the template renders
    // from. Production builds fold the branch away.
    if ((typeof ngDevMode === 'undefined' || ngDevMode) && this.devtoolsTracker) {
      const unregister = this.devtoolsTracker.register({
        key: this.elementKey,
        state: computed(() => elementDevtoolsState(this)),
      });
      this.destroyRef.onDestroy(unregister);
    }

    // One session observation per boot; guards and dedupe live inside touch().
    this.development.touch();
    this.destroyRef.onDestroy(() => this.development.dispose());
    afterEveryRender(() => {
      // Evidence is the mounted outlet itself: an element that is hidden,
      // unready, unknown or repeating over an empty array either renders no
      // outlet at all or renders the fallback, and the identity check below
      // rejects both. That holds per repeat item too, where a single
      // element-level readiness flag never could.
      if (this.destroyed) return;
      const component = this.componentClass();
      if (!component) return;
      for (const outlet of this.outlets()) {
        const instance = outlet.componentInstance;
        if (outlet.ngComponentOutlet !== component || !instance || this.observedInstances.has(instance)) continue;
        this.observedInstances.add(instance);
        this.development.milestone('generative_ui.rendered');
      }
    });
    this.destroyRef.onDestroy(() => {
      const el = this.element();
      if (el && this.ctx.emitEvent) {
        this.ctx.emitEvent({
          type: 'lifecycle',
          event: 'destroyed',
          scope: 'element',
          elementKey: this.elementKey(),
          elementType: el.type,
        });
      }
      this.destroyed = true;
    });

    // Latch mountedReal=true once the real component is selected. Lives in
    // an effect (not the computed) because Angular forbids signal writes
    // inside computed — they're for derivation only. Effects are the
    // idiomatic place for "signal change → signal write" side effects.
    effect(() => {
      if (this.mountedReal()) return;
      const el = this.element();
      if (!el || el.repeat) return;
      // Only latch when notReady is false AND a real component is registered.
      if (!this.notReady() && this.entry()?.component) {
        this.mountedReal.set(true);
      }
    });

    // The same latch, one flag per repeat index. Indexes are the identity the
    // `@for` block tracks, so a component instance and its latch line up.
    effect(() => {
      const el = this.element();
      if (!el?.repeat || !this.entry()?.component) return;
      const raw = this.repeatRawNotReady();
      const latched = this.repeatMountedReal();
      const next = raw.map((notReady, index) => (latched[index] ?? false) || !notReady);
      if (next.length !== latched.length || next.some((v, i) => v !== latched[i])) {
        this.repeatMountedReal.set(next);
      }
    });
  }

  ngOnInit(): void {
    const el = this.element();
    if (el && this.ctx.emitEvent) {
      this.ctx.emitEvent({
        type: 'lifecycle',
        event: 'mounted',
        scope: 'element',
        elementKey: this.elementKey(),
        elementType: el.type,
      });
    }
  }

  /** The UIElement definition from the spec. Only propagates when reference changes. */
  readonly element: Signal<UIElement | undefined> = computed(
    () => this.spec()?.elements?.[this.elementKey()],
    { equal: Object.is },
  );

  /** The full normalized registry entry for this element type. */
  readonly entry = computed<NormalizedEntry | undefined>(() => {
    const el = this.element();
    return el ? this.ctx.registry.getEntry(el.type) : undefined;
  });

  /** The Angular component class for this element type. */
  readonly componentClass = computed<AngularComponentRenderer | null>(() => {
    const el = this.element();
    if (!el) return null;
    return this.entry()?.component ?? null;
  });

  /** Prop resolution context built from store + repeat scope. */
  private readonly propCtx = computed(() =>
    buildPropResolutionContext(
      this.ctx.store,
      this.repeatScope ?? undefined,
      this.ctx.functions,
      this.ctx.directives,
    ),
  );

  /** Keep a mounted component through later missing props. A new class must pass its own gate. */
  private readonly mountedReal = linkedSignal({
    source: this.componentClass,
    computation: () => false,
  });

  /** True when the element is not yet ready to mount the real component.
   *  Delegates to `isElementReady` which checks:
   *  1. Any undefined-valued resolved prop (state binding still loading).
   *  2. A sync Standard-Schema gate if the registry entry declares a schema.
   *  Framework-injected keys (bindings, emit, loading, childKeys, slotKeys, spec) are
   *  excluded — only consumer-resolved props matter for readiness. */
  readonly notReady = computed<boolean>(() => {
    if (this.mountedReal()) return false;
    const el = this.element();
    if (!el || !el.props) return false;
    const resolved = resolveElementProps(el.props, this.propCtx());
    return !isElementReady(this.entry(), resolved);
  });

  /** Picks fallback or real based on notReady. The mountedReal latch is
   *  driven by a constructor effect (not this computed) — Angular forbids
   *  signal writes inside computed. */
  readonly mountClass = computed<AngularComponentRenderer | null>(() => {
    const el = this.element();
    if (!el) return null;
    const real = this.entry()?.component ?? null;
    if (this.notReady()) {
      return this.entry()?.fallback ?? null;
    }
    return real;
  });

  /** Whether the element is visible (non-repeat path). */
  readonly visible = computed(() => {
    const el = this.element();
    if (!el) return false;
    if (this.mountClass() === null) return false;
    return evaluateVisibility(el.visible, this.propCtx());
  });

  /** Invokes the element's `on[event]` handler bindings, honoring every field
   *  of `ActionBinding`: `preventDefault`, `confirm`, `params` (resolved
   *  through the same expression resolver the element props use) and the
   *  `onSuccess` / `onError` follow-ups.
   *
   *  `repeatIndex` names which repeated instance fired, so `{ $item: … }`
   *  params resolve in that row's scope rather than the parent's. */
  private invokeHandlers(
    event: string,
    payload?: Record<string, unknown>,
    repeatIndex?: number,
  ): void {
    const el = this.element();
    if (this.destroyed || !el?.on) return;
    const binding = el.on[event];
    if (!binding) return;
    const bindings = Array.isArray(binding) ? binding : [binding];
    const scope = repeatIndex === undefined ? this.repeatScope : this.repeatScopes()[repeatIndex];
    for (const b of bindings) {
      if (this.destroyed) return;
      if (typeof b?.action !== 'string') continue;
      if (b.preventDefault) preventDefaultOn(payload);
      if (b.confirm && !this.askForConfirmation(b.confirm)) continue;

      if (!Object.hasOwn(this.ctx.handlers ?? {}, b.action)) continue;
      const budget = { remaining: DEFAULT_MAX_ACTION_STEPS };
      const success = () => this.runSteps(b.onSuccess, budget, scope);
      const onError = (error: unknown) =>
        this.runSteps(b.onError, budget, scope, error instanceof Error ? error.message : String(error));

      let pending: void | Promise<void>;
      try {
        const result = this.dispatchAction(b.action, b.params, scope, payload);
        pending = result ? result.then(success) : success();
        if (pending && b.onError) pending = pending.catch(onError);
      } catch (error) {
        if (!b.onError) throw error;
        pending = onError(error);
      }
      // As before, a rejection with no further error handler ends the binding.
      if (pending) void pending.catch(() => undefined);
    }
  }

  /** Keep synchronous steps in the event turn. The same budget applies when
   * a failed success step switches execution to the binding's error steps. */
  private runSteps(
    steps: ActionOnSuccess | undefined,
    budget: { remaining: number },
    scope: RepeatScope | null | undefined,
    message?: string,
  ): void | Promise<void> {
    if (!steps) return;
    const list = Array.isArray(steps) ? steps : [steps];
    let index = 0;
    const next = (): void | Promise<void> => {
      while (index < list.length && budget.remaining > 0 && !this.destroyed) {
        const step = list[index++];
        budget.remaining--;
        if (!step || typeof step !== 'object') continue;
        if ('navigate' in step) {
          if (message === undefined && typeof step.navigate === 'string') this.navigate(step.navigate);
        } else if ('set' in step) {
          if (!step.set || typeof step.set !== 'object' || Array.isArray(step.set)) continue;
          for (const [path, value] of Object.entries(step.set)) {
            if (this.destroyed) return;
            this.ctx.store.set(path, message !== undefined && value === '$error.message' ? message : value);
          }
        } else if (typeof step.action === 'string') {
          if (step.params !== undefined && (!step.params || typeof step.params !== 'object' || Array.isArray(step.params))) continue;
          const result = this.dispatchAction(step.action, step.params, scope);
          if (result) return result.then(next);
        }
      }
    };
    return next();
  }

  /** Asks the user to confirm before running a binding's handler. Returns
   *  false only when a real `window.confirm` answered no — without a
   *  `defaultView` (server-side rendering) there is nobody to ask, so the
   *  handler proceeds. */
  private askForConfirmation(confirm: ActionConfirm): boolean {
    const view = this.document.defaultView;
    if (!view?.confirm) return true;
    return Boolean(view.confirm(confirm.message));
  }

  /** Follows a spec's `navigate` only to an http(s) or relative address. A
   *  spec can come from a model, so `javascript:`, `data:` and other schemes
   *  never reach `location.assign`. */
  private navigate(target: string): void {
    const location = this.document.defaultView?.location;
    if (!location) return;
    let url: URL;
    try {
      url = new URL(target, location.href);
    } catch {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    location.assign(url.href);
  }

  /** Re-read the row and state after earlier steps, including async writes. */
  private dispatchAction(
    name: string,
    params: Record<string, unknown> | undefined,
    scope: RepeatScope | null | undefined,
    payload?: Record<string, unknown>,
  ): Promise<unknown> | undefined {
    const { handlers, store, functions, directives } = this.ctx;
    if (!handlers || !Object.hasOwn(handlers, name)) return undefined;
    const row = scope ? { ...scope, item: store.get(scope.basePath) } : undefined;
    const ctx = buildPropResolutionContext(store, row, functions, directives);
    const resolved = resolveElementProps(params ?? {}, ctx);
    return handlerPromise(runInInjectionContext(this.parentInjector, () => handlers[name]({ ...resolved, ...payload })));
  }

  /** Element-scoped host injected by mounted view components via
   * injectRenderHost(). `set` writes the store; `emit` routes element
   * handlers; `result` surfaces a RenderResultEvent for this element. */
  readonly host: RenderHost = {
    set: (path: string, value: unknown) => { if (this.destroyed) return; this.ctx.store?.set(path, value); },
    emit: (event: string, payload?: Record<string, unknown>) => { if (this.destroyed) return; this.invokeHandlers(event, payload); },
    result: (value: unknown) => { if (this.destroyed) return; this.ctx.emitEvent?.({ type: 'result', value, elementKey: this.elementKey() }); },
  };

  /** The same host, bound to one repeated instance so `host.emit(…)` resolves
   * `$item` action params in that row's scope. */
  private hostForRepeatIndex(index: number): RenderHost {
    return {
      set: this.host.set,
      result: this.host.result,
      emit: (event: string, payload?: Record<string, unknown>) => {
        if (this.destroyed) return;
        this.invokeHandlers(event, payload, index);
      },
    };
  }

  /** Emit function passed to mounted view components as the `emit` framework
   * input. Delegates to the element's `on[event]` handler bindings. */
  private readonly emitFn = (event: string) => {
    this.invokeHandlers(event);
  };

  /** Keep slotKeys defined when a patch removes slots. NgComponentOutlet
   * resets omitted inputs to undefined. Preserve legacy props of that name. */
  private readonly slotInputs = computed(() => {
    const el = this.element();
    const slots = el?.slots;
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) {
      return Object.hasOwn(el?.props ?? {}, 'slotKeys') ? {} : { slotKeys: {} };
    }
    const slotKeys = Object.fromEntries(Object.entries(slots).map(([name, keys]) => [
      name, Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : [],
    ]));
    return { slotKeys };
  });

  /** Resolved inputs for non-repeat elements. */
  readonly resolvedInputs = computed(() => {
    const el = this.element();
    if (!el) return {};
    const ctx = this.propCtx();
    const resolved = resolveElementProps(el.props ?? {}, ctx);
    const bindings = resolveBindings(el.props ?? {}, ctx);
    return {
      ...resolved,
      bindings,
      emit: this.emitFn,
      loading: this.ctx.loading ?? false,
      childKeys: el.children ?? [],
      ...this.slotInputs(),
      spec: this.spec(),
    };
  });

  /** `resolvedInputs` filtered down to keys the target component actually
   * declares — silences NG0303 dev-mode warnings from framework-only
   * inputs (bindings/emit/loading/childKeys/slotKeys/spec) passed to simple view
   * components that don't declare them. */
  readonly filteredResolvedInputs = computed(() =>
    filterInputsForClass(this.mountClass() as Type<unknown> | null, this.resolvedInputs()),
  );

  // --- Repeat support ---

  /** One RepeatScope per repeat item, shared between injectors and inputs. */
  private readonly repeatScopes = computed<RepeatScope[]>(() => {
    const path = this.element()?.repeat?.statePath;
    // A streamed repeat may arrive before its path or parent scope.
    if (typeof path !== 'string' && typeof path?.$item !== 'string') return [];
    const absolute = resolveRepeatStatePath(path, this.repeatScope?.basePath);
    if (absolute === undefined || (absolute !== '' && !absolute.startsWith('/'))) return [];
    const items = this.ctx.store.get(absolute);
    if (!Array.isArray(items)) return [];
    return items.map((item, index) => ({
      item,
      index,
      basePath: resolveRepeatItemStatePath(absolute, index),
    }));
  });

  /** One prop-resolution context per repeat item. Every per-item derivation —
   *  props, bindings, readiness, visibility, action params — resolves through
   *  these, so `{ $item: … }`, `{ $index: … }` and `{ $bindItem: … }` see the
   *  row they belong to instead of the parent scope. */
  private readonly repeatPropCtxs = computed(() =>
    this.repeatScopes().map(scope =>
      buildPropResolutionContext(this.ctx.store, scope, this.ctx.functions, this.ctx.directives),
    ),
  );

  /** Keep the injector for a given row path across store writes. Replacing
   * it would remount the outlet and cancel in-flight child actions. */
  readonly repeatInjectors = linkedSignal<RepeatScope[], DestroyableInjector[]>({
    source: this.repeatScopes,
    computation: (rows, previous) => rows.map(({ basePath }, index) => {
      if (previous?.source[index]?.basePath === basePath) return previous.value[index];
      const scopes = this.repeatScopes;
      const scope: RepeatScope = {
        index,
        basePath,
        get item() { return scopes()[index]?.item; },
      };
      return Injector.create({
        providers: [
          { provide: REPEAT_SCOPE, useValue: scope },
          { provide: RENDER_HOST, useValue: this.hostForRepeatIndex(index) },
        ],
        parent: this.parentInjector,
      });
    }),
  }).asReadonly();

  /** Per-index latch behind {@link RenderElementComponent.repeatNotReady}; written by a constructor
   *  effect because Angular forbids signal writes inside a computed. */
  private readonly repeatMountedReal = linkedSignal({
    source: this.componentClass,
    computation: (): readonly boolean[] => [],
  });

  /** Per-item readiness before the mounted latch is applied. */
  private readonly repeatRawNotReady = computed<boolean[]>(() => {
    const el = this.element();
    if (!el?.repeat) return [];
    const props = el.props;
    if (!props) return this.repeatPropCtxs().map(() => false);
    const entry = this.entry();
    return this.repeatPropCtxs().map(
      ctx => !isElementReady(entry, resolveElementProps(props, ctx)),
    );
  });

  /** Per-item counterpart of {@link RenderElementComponent.notReady}: a row whose `$item`-bound props
   *  have not resolved yet shows the fallback while its ready siblings mount
   *  the real component. Latched per index, exactly as the single mount is. */
  readonly repeatNotReady = computed<boolean[]>(() => {
    const latched = this.repeatMountedReal();
    return this.repeatRawNotReady().map((notReady, index) =>
      latched[index] ? false : notReady,
    );
  });

  /** Per-item counterpart of {@link RenderElementComponent.mountClass}. */
  readonly repeatMountClasses = computed<(AngularComponentRenderer | null)[]>(() => {
    const el = this.element();
    if (!el?.repeat) return [];
    const entry = this.entry();
    const real = entry?.component ?? null;
    const fallback = entry?.fallback ?? null;
    return this.repeatNotReady().map(notReady => (notReady ? fallback : real));
  });

  /** Resolved inputs for each repeat item. */
  readonly repeatInputs = computed(() => {
    const el = this.element();
    if (!el?.repeat) return [];
    return this.repeatPropCtxs().map((ctx, index) => {
      const resolved = resolveElementProps(el.props ?? {}, ctx);
      const bindings = resolveBindings(el.props ?? {}, ctx);
      return {
        ...resolved,
        bindings,
        emit: (event: string) => this.invokeHandlers(event, undefined, index),
        loading: this.ctx.loading ?? false,
        childKeys: el.children ?? [],
        ...this.slotInputs(),
        spec: this.spec(),
      };
    });
  });

  /** `repeatInputs` filtered per-item to declared component inputs — against
   *  that item's own mount class, which may be the fallback while a sibling
   *  already shows the real component. */
  readonly filteredRepeatInputs = computed(() => {
    const classes = this.repeatMountClasses();
    return this.repeatInputs().map((inputs, index) =>
      filterInputsForClass(classes[index] as Type<unknown> | null, inputs),
    );
  });

  /** Per-item visibility for repeat elements. The element's own `visible`
   *  condition is evaluated once per item, in that item's scope, so
   *  `{ $item: … }` and `{ $index: … }` conditions can hide individual rows —
   *  the same rule the non-repeat branch applies to a single mount. */
  readonly repeatVisible = computed<boolean[]>(() => {
    const el = this.element();
    if (!el?.repeat) return [];
    const classes = this.repeatMountClasses();
    return this.repeatPropCtxs().map(
      (ctx, index) => classes[index] !== null && evaluateVisibility(el.visible, ctx),
    );
  });
}
