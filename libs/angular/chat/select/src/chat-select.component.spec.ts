// libs/angular/chat/src/lib/primitives/chat-select/chat-select.component.spec.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatSelectComponent, type ChatSelectOption } from './chat-select.component';

const OPTS: readonly ChatSelectOption[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Bravo' },
  { value: 'c', label: 'Charlie', disabled: true },
];

// SIGNAL-symbol writer for input signals (canonical pattern; setInput()
// silently no-ops with NG0303 under vitest JIT).
function setSignalInput<T>(fixture: ComponentFixture<unknown>, name: string, value: T): void {
  const inputs = fixture.componentInstance as Record<string, unknown>;
  const sig = inputs[name];
  const obj = sig as Record<symbol, unknown>;
  const signalSymbol = Object.getOwnPropertySymbols(obj).find(
    (s) => s.description === 'SIGNAL',
  );
  if (!signalSymbol) throw new Error(`Could not find SIGNAL symbol on input "${name}"`);
  const node = obj[signalSymbol] as {
    applyValueToInputSignal?: (n: unknown, v: T) => void;
    value?: T;
  };
  if (typeof node.applyValueToInputSignal === 'function') {
    node.applyValueToInputSignal(node, value);
  } else {
    node.value = value;
  }
}

describe('ChatSelectComponent', () => {
  let fixture: ComponentFixture<ChatSelectComponent>;
  let host: HTMLElement;
  // The menu renders through the chat connected-overlay primitive (a body-level
  // portal), so it lives in .chat-overlay-container, NOT inside the component host.
  const overlayRoot = () => document.querySelector('.chat-overlay-container') as HTMLElement | null;

  const trigger = () => host.querySelector<HTMLButtonElement>('.chat-select__trigger')!;
  const menu = () => overlayRoot()?.querySelector('.chat-select__menu') ?? null;
  const optionEls = () => overlayRoot()?.querySelectorAll<HTMLButtonElement>('.chat-select__option') ?? ([] as unknown as NodeListOf<HTMLButtonElement>);

  beforeEach(() => {
    fixture = TestBed.createComponent(ChatSelectComponent);
    setSignalInput(fixture, 'options', OPTS);
    setSignalInput(fixture, 'value', 'a');
    fixture.detectChanges();
    host = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    // Destroying the fixture detaches the overlay, clearing the
    // overlay container between tests.
    fixture.destroy();
    overlayRoot()?.remove();
  });

  it('renders the selected option label', () => {
    expect(host.querySelector('.chat-select__label')?.textContent).toContain('Alpha');
  });

  it('opens with ArrowUp and moves to the first and last enabled choices', () => {
    const press = (target: Element, key: string) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    press(trigger(), 'ArrowUp');
    fixture.detectChanges();
    expect(document.activeElement).toBe(optionEls()[1]);
    press(optionEls()[1], 'Home');
    expect(document.activeElement).toBe(optionEls()[0]);
    press(optionEls()[0], 'End');
    expect(document.activeElement).toBe(optionEls()[1]);
    press(optionEls()[1], 'Escape');
    fixture.detectChanges();
    press(trigger(), 'ArrowDown');
    fixture.detectChanges();
    expect(document.activeElement).toBe(optionEls()[0]);
  });

  it('falls back to placeholder when value not in options', () => {
    setSignalInput(fixture, 'value', '');
    setSignalInput(fixture, 'placeholder', 'Pick one');
    fixture.detectChanges();
    expect(host.querySelector('.chat-select__label')?.textContent).toContain('Pick one');
  });

  it('focuses the selected option and skips disabled options when navigating', () => {
    fixture.componentInstance.value.set('b');
    trigger().click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(optionEls()[1]);
    optionEls()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(optionEls()[0]);
  });

  it('falls back to the first enabled option for a disabled selection', () => {
    setSignalInput(fixture, 'options', [OPTS[2], OPTS[0]]);
    fixture.componentInstance.value.set('c');
    trigger().click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(optionEls()[1]);
  });

  it('mounts inside the owning dialog and consumes Escape before it reaches the dialog', () => {
    const dialog = document.createElement('dialog');
    dialog.open = true;
    document.body.append(dialog);
    dialog.append(host);
    try {
      let escaped = false;
      dialog.onkeydown = () => { escaped = true; };
      trigger().click();
      fixture.detectChanges();
      const option = dialog.querySelector<HTMLElement>('[role=option]')!;
      expect(document.activeElement).toBe(option);
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      option.dispatchEvent(escape);
      fixture.detectChanges();
      expect(escape.defaultPrevented).toBe(true);
      expect(escaped).toBe(false);
      expect(document.activeElement).toBe(trigger());
      expect(dialog.querySelector('[role=listbox]')).toBeNull();
    } finally {
      dialog.remove();
    }
  });

  it('opens the menu on trigger click', () => {
    expect(menu()).toBeNull();
    trigger().click();
    fixture.detectChanges();
    expect(menu()).not.toBeNull();
    expect(optionEls().length).toBe(3);
  });

  it('renders an option description as a subtitle, and omits it when absent', () => {
    setSignalInput(fixture, 'options', [
      { value: 'a', label: 'Alpha', description: 'The first letter' },
      { value: 'b', label: 'Bravo' },
    ] as readonly ChatSelectOption[]);
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();
    const opts = optionEls();
    expect(opts[0].querySelector('.chat-select__option-desc')?.textContent).toContain('The first letter');
    expect(opts[1].querySelector('.chat-select__option-desc')).toBeNull();
  });

  it('emits valueChange and closes the menu on option click', () => {
    let emitted: string | undefined;
    fixture.componentInstance.value.subscribe((v) => { emitted = v; });
    trigger().click();
    fixture.detectChanges();
    optionEls()[1].click();
    fixture.detectChanges();
    expect(emitted).toBe('b');
    expect(menu()).toBeNull();
  });

  it('does not select a disabled option', () => {
    let emitted: string | undefined;
    fixture.componentInstance.value.subscribe((v) => { emitted = v; });
    trigger().click();
    fixture.detectChanges();
    const charlie = optionEls()[2];
    expect(charlie.disabled).toBe(true);
    charlie.click();
    fixture.detectChanges();
    expect(emitted).toBeUndefined();
  });

  it('closes the menu on Escape', () => {
    trigger().click();
    fixture.detectChanges();
    expect(menu()).not.toBeNull();
    const evt = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    menu()!.dispatchEvent(evt);
    fixture.detectChanges();
    expect(menu()).toBeNull();
  });

  it('closes the menu on Escape when focus is still on the trigger — bug #198 regression', () => {
    // Live Chrome smoke caught: clicking the trigger to open the menu leaves
    // focus on the trigger (not the menu). Pressing Escape there used to be
    // ignored — only Escape inside the menu was handled. Fix: handle Escape
    // in onTriggerKeydown when the menu is open.
    const t = trigger();
    t.click();
    fixture.detectChanges();
    expect(menu()).not.toBeNull();
    const evt = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    t.dispatchEvent(evt);
    fixture.detectChanges();
    expect(menu()).toBeNull();
  });

  it('disables the trigger when [disabled]=true', () => {
    setSignalInput(fixture, 'disabled', true);
    fixture.detectChanges();
    expect(trigger().disabled).toBe(true);
  });

  it('dismisses an open menu when disabled and stays closed after re-enabling', () => {
    trigger().click();
    fixture.detectChanges();
    expect(menu()).not.toBeNull();
    setSignalInput(fixture, 'disabled', true);
    fixture.detectChanges();
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().hasAttribute('aria-controls')).toBe(false);
    setSignalInput(fixture, 'disabled', false);
    fixture.detectChanges();
    expect(menu()).toBeNull();
    expect(fixture.componentInstance.value()).toBe('a');
  });
});
