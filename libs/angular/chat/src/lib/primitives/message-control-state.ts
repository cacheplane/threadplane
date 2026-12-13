import { inject, InjectionToken, type Signal } from '@angular/core';

/** Shared by built-in controls in the transcript's view only. */
export const MESSAGE_CONTROLS_DISABLED = new InjectionToken<Signal<boolean>>('Message controls disabled');

export function controlDisabled(disabled: Signal<boolean>): () => boolean {
  const blocked = inject(MESSAGE_CONTROLS_DISABLED, { host: true, optional: true });
  return blocked ? () => disabled() || blocked() : disabled;
}
