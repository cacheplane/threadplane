import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ROW_DISCLOSURES } from '../disclosure-state';
import { ChatTraceComponent, type TraceState } from './chat-trace.component';

function mountTrace(state?: TraceState, defaultExpanded?: boolean) {
  const fixture = TestBed.createComponent(ChatTraceComponent);
  if (state !== undefined) fixture.componentRef.setInput('state', state);
  if (defaultExpanded !== undefined) fixture.componentRef.setInput('defaultExpanded', defaultExpanded);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  expect(root.getAttribute('data-state')).toBe(state ?? 'pending');
  const button = root.querySelector('button')!;

  return {
    expectExpanded(expected: boolean) {
      expect(root.getAttribute('data-expanded')).toBe(String(expected));
      expect(button.getAttribute('aria-expanded')).toBe(String(expected));
      expect(!!root.querySelector('.chat-trace__content')).toBe(expected);
    },
    toggle() {
      button.click();
      fixture.detectChanges();
    },
    setState(next: TraceState) {
      fixture.componentRef.setInput('state', next);
      fixture.detectChanges();
    },
  };
}

describe('ChatTraceComponent', () => {
  it.each([
    [undefined, undefined, false],
    ['running', undefined, true],
    ['done', undefined, false],
    ['error', undefined, true],
    ['done', true, true],
    ['done', false, false],
  ] as const)('state %s and defaultExpanded %s render expanded=%s', (state, initial, expected) => {
    mountTrace(state, initial).expectExpanded(expected);
  });

  it('opens a pending trace on click', () => {
    const trace = mountTrace('pending');
    trace.expectExpanded(false);
    trace.toggle();
    trace.expectExpanded(true);
  });

  it('closes a running trace on click', () => {
    const trace = mountTrace('running');
    trace.expectExpanded(true);
    trace.toggle();
    trace.expectExpanded(false);
  });

  it('clears a manual collapse when returning to running', () => {
    const trace = mountTrace('running');
    trace.toggle();
    trace.expectExpanded(false);
    trace.setState('pending');
    trace.expectExpanded(false);
    trace.setState('running');
    trace.expectExpanded(true);
  });

  it('clears a manual collapse when entering error', () => {
    const trace = mountTrace('running');
    trace.toggle();
    trace.expectExpanded(false);
    trace.setState('error');
    trace.expectExpanded(true);
  });

  it('collapses immediately when a run finishes', () => {
    const trace = mountTrace('running');
    trace.expectExpanded(true);
    trace.setState('done');
    trace.expectExpanded(false);
  });

  it('updates expansion attributes when a pending run starts', () => {
    const trace = mountTrace('pending');
    trace.expectExpanded(false);
    trace.setState('running');
    trace.expectExpanded(true);
  });

  it('reads and writes the row disclosure and clears it on a new run', () => {
    const override = signal<boolean | null>(true);
    TestBed.configureTestingModule({ providers: [{ provide: ROW_DISCLOSURES, useValue: () => override }] });
    const trace = mountTrace('done');
    trace.expectExpanded(true);
    trace.toggle();
    expect(override()).toBe(false);
    trace.expectExpanded(false);
    trace.setState('running');
    expect(override()).toBeNull();
    trace.expectExpanded(true);
  });
});
