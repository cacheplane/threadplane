import {
  DEFAULT_MAX_ACTION_STEPS,
  getByPath,
  resolveElementProps,
} from '@json-render/core';
import type {
  ActionBinding,
  ActionOnSuccess,
  PropResolutionContext,
} from '@json-render/core';
import type {
  ReactRenderHandlers,
  RenderActionHandler,
  RenderEvent,
  RenderStore,
  RenderValue,
} from './types.js';
import { ownRenderValue } from './values.js';

type Params = Readonly<Record<string, RenderValue>>;
const NO_PARAMS: Params = Object.freeze(Object.create(null));

/** What every element of one mounted tree shares: the latest handlers, store and listener. */
export interface Interaction {
  readonly handler: (action: string) => RenderActionHandler | undefined;
  readonly store: () => RenderStore | undefined;
  readonly stateModel: () => PropResolutionContext['stateModel'];
  readonly report: (event: RenderEvent) => void;
  /** False once the tree unmounts: late async follow-ups and events are dropped. */
  readonly alive: () => boolean;
}

/** Rejects a handler map that is not a plain record of functions. */
export function checkRenderHandlers(
  input: ReactRenderHandlers | undefined
): void {
  if (input === undefined) return;
  if (
    input === null ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    throw new TypeError('Render handler maps must be plain records.');
  if (Object.getOwnPropertySymbols(input).length)
    throw new TypeError('Render handler maps cannot contain symbol keys.');
  for (const descriptor of Object.values(
    Object.getOwnPropertyDescriptors(input)
  )) {
    if (!('value' in descriptor) || typeof descriptor.value !== 'function')
      throw new TypeError('Render handler maps must contain only functions.');
  }
}

/** The element's own copy of its `on` bindings for one event, or none. */
function bindingsFor(on: unknown, event: string): readonly ActionBinding[] {
  if (on === undefined || on === null) return [];
  const owned = ownRenderValue(on, true) as Readonly<Record<string, unknown>>;
  if (!Object.hasOwn(owned, event)) return [];
  const value = owned[event];
  const list = Array.isArray(value) ? value : [value];
  return list.filter(
    (binding): binding is ActionBinding =>
      binding !== null &&
      typeof binding === 'object' &&
      typeof (binding as { action?: unknown }).action === 'string'
  );
}

function preventDefault(source: unknown): void {
  const call = (source as { preventDefault?: unknown } | null | undefined)
    ?.preventDefault;
  if (typeof call === 'function') call.call(source);
}

function confirmed(message: string): boolean {
  const view = globalThis.window;
  if (typeof view?.confirm !== 'function') return true;
  return Boolean(view.confirm(message));
}

/** Follows a spec's `navigate` only to an http(s) or relative address. */
function navigate(target: string): void {
  const location = globalThis.location;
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

/** Writes a follow-up's `set` map; after a failure, `'$error.message'` becomes the error's message. */
function write(
  interaction: Interaction,
  entries: Record<string, unknown>,
  failure?: { readonly error: unknown }
) {
  const store = interaction.store();
  if (!store) return;
  for (const [path, value] of Object.entries(entries)) {
    if (!interaction.alive()) return;
    store.set(
      path,
      failure && value === '$error.message'
        ? failure.error instanceof Error
          ? failure.error.message
          : String(failure.error)
        : ownRenderValue(value)
    );
  }
}

function invoke(
  interaction: Interaction,
  action: string,
  handler: RenderActionHandler,
  params: Params
): void | Promise<void> {
  const report = (result: unknown) => {
    if (interaction.alive())
      interaction.report({ type: 'handler', action, params, result });
  };
  const result = handler(params);
  if (
    result !== null &&
    (typeof result === 'object' || typeof result === 'function') &&
    typeof (result as PromiseLike<unknown>).then === 'function'
  ) {
    return Promise.resolve(result as PromiseLike<unknown>).then(
      report,
      (error: unknown) => {
        report(undefined);
        throw error;
      }
    );
  }
  report(result);
}

/** An earlier binding or step may have written state before React renders again. */
function resolveParams(
  interaction: Interaction,
  context: PropResolutionContext,
  params: ActionBinding['params'],
  payload: Params = NO_PARAMS
): Params {
  if (!params) return payload;
  const stateModel = interaction.stateModel();
  const repeatItem =
    context.repeatBasePath === undefined
      ? undefined
      : getByPath(stateModel, context.repeatBasePath);
  const resolved = resolveElementProps(params, { ...context, stateModel, repeatItem });
  return ownRenderValue({ ...resolved, ...payload }) as Params;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Stay synchronous until a handler returns a promise. Both branches share one step limit. */
function run(
  interaction: Interaction,
  binding: ActionBinding,
  handler: RenderActionHandler,
  params: Params,
  context: PropResolutionContext
) {
  let remaining: number = DEFAULT_MAX_ACTION_STEPS;
  function sequence(steps?: ActionOnSuccess, failure?: { error: unknown }) {
    if (!steps) return;
    const list = Array.isArray(steps) ? steps : [steps];
    let index = 0;
    function next(): void | Promise<void> {
      while (index < list.length && interaction.alive()) {
        if (remaining === 0) {
          console.warn(
            `Stopped action "${binding.action}" after ${DEFAULT_MAX_ACTION_STEPS} steps.`
          );
          return;
        }
        remaining -= 1;
        const step = list[index++];
        if (!step || typeof step !== 'object') continue;
        if ('navigate' in step) {
          if (!failure && typeof step.navigate === 'string')
            navigate(step.navigate);
        } else if ('set' in step) {
          if (isRecord(step.set)) write(interaction, step.set, failure);
        } else if (typeof step.action === 'string') {
          if (step.params !== undefined && !isRecord(step.params)) continue;
          const named = interaction.handler(step.action);
          if (!named) continue;
          const values = resolveParams(interaction, context, step.params);
          const pending = invoke(interaction, step.action, named, values);
          if (pending) return pending.then(next);
        }
      }
    }
    return next();
  }
  const succeed = () => sequence(binding.onSuccess);
  const fail = (error: unknown) => sequence(binding.onError, { error });
  let pending: void | Promise<void>;
  try {
    const result = invoke(interaction, binding.action, handler, params);
    const success = result ? result.then(succeed) : succeed();
    pending = success && success.catch(fail);
  } catch (error) {
    if (!binding.onError) throw error;
    pending = fail(error);
  }
  // emit is synchronous. A rejected error handler already reported an undefined result.
  if (pending) pending.catch(() => undefined);
}

/**
 * Runs an element's bindings for one event, in order. Params resolve against the element's own
 * context (its repeat row included); the view's payload wins on key collisions.
 */
export function dispatchElementEvent(
  interaction: Interaction,
  on: unknown,
  event: string,
  context: PropResolutionContext,
  payload: Readonly<Record<string, RenderValue>> | undefined,
  source?: { preventDefault(): void }
): void {
  if (!interaction.alive()) return;
  const supplied =
    payload === undefined
      ? NO_PARAMS
      : (ownRenderValue(payload) as Readonly<Record<string, RenderValue>>);
  if (
    supplied === null ||
    typeof supplied !== 'object' ||
    Array.isArray(supplied)
  )
    throw new TypeError('A render event payload must be a plain record.');
  for (const binding of bindingsFor(on, event)) {
    if (!interaction.alive()) return;
    // As in Angular: the default is prevented even when the user then
    // declines the confirm or the application supplied no handler.
    if (binding.preventDefault) preventDefault(source);
    if (binding.confirm && !confirmed(binding.confirm.message)) continue;
    const handler = interaction.handler(binding.action);
    if (!handler) continue;
    const params = resolveParams(interaction, context, binding.params, supplied);
    run(interaction, binding, handler, params, context);
  }
}
