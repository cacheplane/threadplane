import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChatTraceComponent, type TraceState } from './chat-trace.component';

function renderTrace(state: TraceState) {
  const fixture = TestBed.createComponent(ChatTraceComponent);
  const host: HTMLElement = fixture.nativeElement;
  const button = () => host.querySelector('button') as HTMLButtonElement;
  const setState = (next: TraceState) => {
    fixture.componentRef.setInput('state', next);
    fixture.detectChanges();
  };
  setState(state);
  return {
    setState,
    toggle: () => {
      button().click();
      fixture.detectChanges();
    },
    expanded: () => button().getAttribute('aria-expanded') === 'true' && !!host.querySelector('.chat-trace__content'),
  };
}

describe('ChatTraceComponent', () => {
  it.each([
    ['pending', false],
    ['running', true],
    ['done', false],
    ['error', true],
  ] as const)('opens by itself only while it needs attention: %s', (state, open) => {
    expect(renderTrace(state).expanded()).toBe(open);
  });

  it('keeps the reader’s choice until the trace runs or fails again', () => {
    const trace = renderTrace('running');
    trace.toggle();
    expect(trace.expanded()).toBe(false);

    trace.setState('done');
    expect(trace.expanded()).toBe(false);

    trace.setState('running');
    expect(trace.expanded()).toBe(true);
  });
});
