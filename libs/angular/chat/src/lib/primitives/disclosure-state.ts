import { inject, InjectionToken, signal, type WritableSignal } from '@angular/core';

// A manual override is independent of the automatic streaming/error defaults.
export type Disclosure = WritableSignal<boolean | null>;
export const ROW_DISCLOSURES = new InjectionToken<() => Disclosure>('Row disclosures');

export function disclosureOverride(): Disclosure {
  return inject(ROW_DISCLOSURES, { optional: true })?.() ?? signal(null);
}
