import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  getInterruptFromAgent,
  interruptReasonText,
  ChatInterruptPanelComponent,
} from './chat-interrupt-panel.component';
import type { InterruptAction } from './chat-interrupt-panel.component';
import { mockAgent } from '../../testing/mock-agent';
import type { AgentInterrupt } from '../../agent';

describe('getInterruptFromAgent()', () => {
  it('returns undefined when the agent lists no interrupts at all', () => {
    const agent = mockAgent();
    expect(agent.interrupts()).toBeUndefined();
    expect(getInterruptFromAgent(agent)).toBeUndefined();
  });

  it('returns undefined when agent.interrupts() is empty', () => {
    const agent = mockAgent({ interrupts: [] });
    expect(agent.interrupts()).toEqual([]);
    expect(getInterruptFromAgent(agent)).toBeUndefined();
  });

  it('returns the interrupt value when present', () => {
    const agent = mockAgent();
    const mockInterrupt: AgentInterrupt = { id: 'int-1', value: { question: 'Confirm?' }, resumable: true };
    agent.interrupts.set([mockInterrupt]);
    // The agent publishes its own frozen copy: same data, and the very object it lists.
    expect(getInterruptFromAgent(agent)).toEqual(mockInterrupt);
    expect(getInterruptFromAgent(agent)).toBe(agent.interrupts()?.[0]);
  });

  it('returns the first interrupt when a run paused on several', () => {
    const agent = mockAgent({
      interrupts: [
        { id: 'int-1', value: 'first' },
        { id: 'int-2', value: 'second' },
      ],
    });
    expect(getInterruptFromAgent(agent)?.id).toBe('int-1');
  });

  it('updates reactively when interrupt signal changes', () => {
    const agent = mockAgent();
    const interrupt1: AgentInterrupt = { id: 'int-1', value: 'first', resumable: true };
    const interrupt2: AgentInterrupt = { id: 'int-2', value: 'second', resumable: false };

    agent.interrupts.set([interrupt1]);
    expect(getInterruptFromAgent(agent)).toEqual(interrupt1);

    agent.interrupts.set([interrupt2]);
    expect(getInterruptFromAgent(agent)).toEqual(interrupt2);

    agent.interrupts.set([]);
    expect(getInterruptFromAgent(agent)).toBeUndefined();
  });
});

describe('interruptReasonText()', () => {
  it('returns the reason string when value.reason is a string', () => {
    const ix: AgentInterrupt = {
      id: 'int-1',
      value: { type: 'approval_request', reason: 'User asked for deletion of /etc/important' },
      resumable: true,
    };
    expect(interruptReasonText(ix)).toBe('User asked for deletion of /etc/important');
  });

  it('falls back to a JSON dump when value has no string reason field', () => {
    const ix: AgentInterrupt = {
      id: 'int-2',
      value: { type: 'approval_request', meta: { count: 3 } },
      resumable: true,
    };
    const out = interruptReasonText(ix);
    expect(out).toContain('"type": "approval_request"');
    expect(out).toContain('"count": 3');
  });

  it('returns string value directly when value is a plain string', () => {
    const ix: AgentInterrupt = { id: 'int-3', value: 'Please confirm', resumable: true };
    expect(interruptReasonText(ix)).toBe('Please confirm');
  });

  it('returns "" when interrupt is undefined', () => {
    expect(interruptReasonText(undefined)).toBe('');
  });

  it('shows the backend message for a pause that carries no value', () => {
    expect(interruptReasonText({ id: 'int-5', message: 'Approve the refund?', reason: 'tool_approval' })).toBe(
      'Approve the refund?',
    );
  });

  it('shows the backend reason when there is neither a value nor a message', () => {
    expect(interruptReasonText({ id: 'int-6', reason: 'tool_approval' })).toBe('tool_approval');
  });

  it('prefers the value over the backend message', () => {
    expect(interruptReasonText({ id: 'int-7', value: 'Please confirm', message: 'ignored' })).toBe('Please confirm');
  });

  it('keeps the empty JSON dump for a pause with no value, message or reason', () => {
    expect(interruptReasonText({ id: 'int-8' })).toBe('""');
  });

  it('falls back to JSON when reason is not a string (e.g. nested object)', () => {
    const ix: AgentInterrupt = {
      id: 'int-4',
      value: { reason: { nested: 'oops' } },
      resumable: true,
    };
    const out = interruptReasonText(ix);
    expect(out).toContain('"nested": "oops"');
  });
});

describe('ChatInterruptPanelComponent', () => {
  it('renders the first pending interrupt and emits the chosen action', () => {
    const agent = mockAgent();
    const fixture = TestBed.createComponent(ChatInterruptPanelComponent);
    fixture.componentRef.setInput('agent', agent);
    const actions: InterruptAction[] = [];
    fixture.componentInstance.action.subscribe((action) => actions.push(action));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.chat-interrupt-panel')).toBeNull();

    agent.interrupts.set([
      { id: 'int-1', message: 'Approve the refund?' },
      { id: 'int-2', value: 'second' },
    ]);
    fixture.detectChanges();
    expect(root.querySelector('.chat-interrupt-panel__body')?.textContent).toBe('Approve the refund?');
    root.querySelector<HTMLButtonElement>('.btn-primary')?.click();
    root.querySelector<HTMLButtonElement>('.btn-primary')?.click();
    expect(actions).toEqual(['accept']);

    agent.interrupts.set([]);
    fixture.detectChanges();
    expect(root.querySelector('.chat-interrupt-panel')).toBeNull();
  });

  it('groups review actions in a warning and unlocks them for the next interrupt', () => {
    const agent = mockAgent({ interrupts: [{ id: 'first', value: 'Reserve seats?' }] });
    const fixture = TestBed.createComponent(ChatInterruptPanelComponent);
    fixture.componentRef.setInput('agent', agent);
    const actions: InterruptAction[] = [];
    fixture.componentInstance.action.subscribe((action) => actions.push(action));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const panel = root.querySelector('[role="status"][data-tone="warning"]');
    const buttons = Array.from(panel!.querySelectorAll<HTMLButtonElement>('.tp-status-panel__actions button'));
    expect(buttons.map((button) => button.textContent)).toEqual(['Accept', 'Edit', 'Respond', 'Ignore']);
    buttons[1].click();
    buttons[2].click();
    buttons[3].click();
    fixture.detectChanges();
    expect(actions).toEqual(['edit', 'respond', 'ignore']);
    expect(buttons.every((button) => button.disabled)).toBe(true);
    agent.interrupts.set([{ id: 'second', value: 'Book a hotel?' }]);
    fixture.detectChanges();
    expect(buttons.every((button) => !button.disabled)).toBe(true);
  });
});
