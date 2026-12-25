// libs/angular/chat/threads/src/chat-overflow-menu.component.spec.ts
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatOverflowMenuComponent, type OverflowMenuItem } from './chat-overflow-menu.component';

function render(opts: { open?: boolean; items?: OverflowMenuItem[] } = {}) {
  const fixture = TestBed.createComponent(ChatOverflowMenuComponent);
  fixture.componentRef.setInput('open', opts.open ?? true);
  if (opts.items !== undefined) fixture.componentRef.setInput('items', opts.items);
  fixture.detectChanges();
  return fixture;
}

describe('ChatOverflowMenuComponent', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('navigates to the first and last available action without selecting disabled items', () => {
    render({ items: [
      { id: 'a', label: 'Rename' },
      { id: 'b', label: 'Archive' },
      { id: 'c', label: 'Delete', disabled: true },
    ] });
    const menu = document.querySelector('[role="menu"][aria-label="Actions"]')!;
    const items = menu.querySelectorAll('[role="menuitem"]');
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
  });

  it('measures the active menu and flips above the trigger, returning focus on Escape', () => {
    render({ items: [{ id: 'other', label: 'Other' }] });
    const fixture = render({ open: false, items: [
      { id: 'disabled', label: 'Disabled', disabled: true }, { id: 'a', label: 'Active' },
    ] });
    const anchor = document.createElement('button');
    fixture.nativeElement.append(anchor);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this === anchor
        ? new DOMRect(300, window.innerHeight - 40, 30, 30)
        : new DOMRect(0, 0, 240, 100);
    });
    fixture.componentRef.setInput('anchor', anchor);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(document.activeElement?.textContent?.trim()).toBe('Active');
    const pane = document.activeElement!.closest<HTMLElement>('.chat-overlay-pane')!;
    expect(pane.style.left).toBe('90px');
    expect(pane.style.top).toBe(`${window.innerHeight - 144}px`);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(anchor);
  });

  it('clamps a pointer menu against the right and bottom viewport margins', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
    const fixture = render({ open: false });
    fixture.componentRef.setInput('anchorPos', { x: window.innerWidth, y: window.innerHeight });
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const pane = document.querySelector<HTMLElement>('.chat-overlay-pane')!;
    expect(pane.style.left).toBe(`${window.innerWidth - 208}px`);
    expect(pane.style.top).toBe(`${window.innerHeight - 108}px`);
  });

  it('renders nothing when open is false', () => {
    render({ open: false, items: [{ id: 'a', label: 'A' }] });
    expect(document.querySelector('.chat-overflow-menu')).toBeNull();
  });

  it('renders items list when open is true', () => {
    render({
      items: [
        { id: 'rename', label: 'Rename' },
        { id: 'delete', label: 'Delete', tone: 'destructive' },
      ],
    });
    const items = document.querySelectorAll('.chat-overflow-menu__item');
    expect(items.length).toBe(2);
    expect(items[0].textContent?.trim()).toBe('Rename');
    expect(items[1].textContent?.trim()).toBe('Delete');
  });

  it('applies destructive class to destructive-tone items', () => {
    render({ items: [{ id: 'd', label: 'D', tone: 'destructive' }] });
    const item = document.querySelector('.chat-overflow-menu__item')!;
    expect(item.classList.contains('chat-overflow-menu__item--destructive')).toBe(true);
  });

  it('applies disabled class and aria-disabled to disabled items', () => {
    render({ items: [{ id: 'x', label: 'X', disabled: true }] });
    const item = document.querySelector('.chat-overflow-menu__item')!;
    expect(item.classList.contains('chat-overflow-menu__item--disabled')).toBe(true);
    expect(item.getAttribute('aria-disabled')).toBe('true');
  });

  it('item click emits itemSelected and closed', () => {
    const fixture = render({ items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] });
    let selected: string | undefined;
    let closes = 0;
    fixture.componentInstance.itemSelected.subscribe((id: string) => { selected = id; });
    fixture.componentInstance.closed.subscribe(() => { closes++; });
    const items = document.querySelectorAll('.chat-overflow-menu__item');
    (items[1] as HTMLElement).click();
    expect(selected).toBe('b');
    expect(closes).toBe(1);
  });

  it('disabled item click is a no-op', () => {
    const fixture = render({ items: [{ id: 'x', label: 'X', disabled: true }] });
    let emits = 0;
    fixture.componentInstance.itemSelected.subscribe(() => { emits++; });
    fixture.componentInstance.closed.subscribe(() => { emits++; });
    (document.querySelector('.chat-overflow-menu__item') as HTMLElement).click();
    expect(emits).toBe(0);
  });

  it('scrim click emits closed', () => {
    const fixture = render({ items: [{ id: 'a', label: 'A' }] });
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => { closes++; });
    (document.querySelector('.chat-overflow-menu__scrim') as HTMLElement).click();
    expect(closes).toBe(1);
  });

  it('Esc on the menu emits closed', () => {
    const fixture = render({ items: [{ id: 'a', label: 'A' }] });
    let closes = 0;
    fixture.componentInstance.closed.subscribe(() => { closes++; });
    const menu = document.querySelector('.chat-overflow-menu')!;
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closes).toBe(1);
  });
});
