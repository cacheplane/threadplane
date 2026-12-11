import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChatMessageVersionsComponent } from './chat-message-versions.component';

describe('ChatMessageVersionsComponent', () => {
  function render(index: number, count: number) {
    const fixture = TestBed.createComponent(ChatMessageVersionsComponent);
    fixture.componentRef.setInput('index', index);
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const previous = () => root.querySelector<HTMLButtonElement>('button[aria-label="Previous version"]')!;
    const next = () => root.querySelector<HTMLButtonElement>('button[aria-label="Next version"]')!;
    const label = () => root.querySelector('.chat-message-versions__label')!.textContent!.trim();
    const status = () => root.querySelector('[role="status"]')!;
    const selected: number[] = [];
    fixture.componentInstance.select.subscribe((i) => selected.push(i));
    return { fixture, previous, next, label, status, selected };
  }

  it('shows "{n} of {N}" with named Previous and Next buttons', () => {
    const { previous, next, label } = render(1, 3);
    expect(label()).toBe('2 of 3');
    expect(previous()).not.toBeNull();
    expect(next()).not.toBeNull();
    expect(previous().disabled).toBe(false);
    expect(next().disabled).toBe(false);
  });

  it('emits the neighbouring 0-based index', () => {
    const { previous, next, selected } = render(1, 3);
    previous().click();
    next().click();
    expect(selected).toEqual([0, 2]);
  });

  it('disables Previous on the first version and Next on the last', () => {
    const first = render(0, 3);
    expect(first.previous().disabled).toBe(true);
    expect(first.next().disabled).toBe(false);

    const last = render(2, 3);
    expect(last.previous().disabled).toBe(false);
    expect(last.next().disabled).toBe(true);
  });

  it('disables both buttons, without hiding them, while disabled', () => {
    const { fixture, previous, next } = render(1, 3);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(previous().disabled).toBe(true);
    expect(next().disabled).toBe(true);
  });

  it('announces the version on screen in a polite live region after a change, not on mount', () => {
    const { fixture, status, label } = render(1, 3);
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(status().textContent!.trim()).toBe('');

    fixture.componentRef.setInput('index', 2);
    fixture.detectChanges();
    expect(label()).toBe('3 of 3');
    expect(status().textContent!.trim()).toBe('Showing version 3 of 3');
  });
});
