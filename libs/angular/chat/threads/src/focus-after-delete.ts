import { afterNextRender, ElementRef, inject, Injector } from '@angular/core';

/** Schedule focus after Angular removes the row and closes the native dialog. */
export function injectFocusAfterDelete() {
  const injector = inject(Injector);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  return (index: number) => {
    afterNextRender(() => {
      const list = host.querySelector('ul');
      if (!list || !list.isConnected) return;
      const rows = list.querySelectorAll<HTMLElement>(':scope > li > button:first-child');
      (rows[Math.min(index, rows.length - 1)] ?? list).focus();
    }, { injector });
  };
}
