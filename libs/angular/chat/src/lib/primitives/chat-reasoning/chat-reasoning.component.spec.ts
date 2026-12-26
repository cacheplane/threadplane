import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Component, signal } from '@angular/core';
import { ChatReasoningComponent } from './chat-reasoning.component';
import { ChatStreamingMdComponent } from '../../streaming/streaming-markdown.component';
import { completeDelivery, streamingDelivery, type MessageDelivery } from '../../agent';

@Component({
  standalone: true,
  imports: [ChatReasoningComponent],
  template: `
    <chat-reasoning
      [content]="content()"
      [delivery]="delivery()"
      [answered]="answered()"
      [durationMs]="durationMs()"
      [steps]="steps()"
      [defaultExpanded]="defaultExpanded()"
    />
  `,
})
class HostComponent {
  content = signal<string>('I considered the problem.');
  delivery = signal<MessageDelivery>(completeDelivery('reasoning-1', 'success'));
  answered = signal(false);
  durationMs = signal<number | undefined>(undefined);
  steps = signal(1);
  defaultExpanded = signal<boolean>(false);
}

function makeFixture() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return fixture;
}

function getEl(fixture: ReturnType<typeof makeFixture>): HTMLElement {
  return fixture.nativeElement.querySelector('chat-reasoning');
}

function getHeader(fixture: ReturnType<typeof makeFixture>): HTMLButtonElement {
  return fixture.nativeElement.querySelector('chat-reasoning button.chat-reasoning__header');
}

function getLabelText(fixture: ReturnType<typeof makeFixture>): string {
  return fixture.nativeElement.querySelector('chat-reasoning .chat-reasoning__label')?.textContent?.trim() ?? '';
}

describe('ChatReasoningComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
  });

  it('hides itself when content is empty', () => {
    const fixture = makeFixture();
    fixture.componentInstance.content.set('');
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-has-content')).toBe('false');
  });

  it('shows itself when content is non-empty', () => {
    const fixture = makeFixture();
    expect(getEl(fixture).getAttribute('data-has-content')).toBe('true');
  });

  it('renders "Thinking…" while streaming', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getLabelText(fixture)).toContain('Thinking');
  });

  it('renders "Thought for Ns" when idle with durationMs', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.componentInstance.durationMs.set(4000);
    fixture.detectChanges();
    expect(getLabelText(fixture)).toContain('Thought for 4s');
  });

  it('renders "Show reasoning" when idle without durationMs', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.componentInstance.durationMs.set(undefined);
    fixture.detectChanges();
    expect(getLabelText(fixture)).toContain('Show reasoning');
  });

  it('starts collapsed by default', () => {
    const fixture = makeFixture();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
  });

  it('starts expanded when defaultExpanded=true', () => {
    const fixture = makeFixture();
    fixture.componentInstance.defaultExpanded.set(true);
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
  });

  it('force-expands while streaming', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
  });

  it('toggles open and closed on header click', () => {
    const fixture = makeFixture();
    const header = getHeader(fixture);
    header.click();
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    header.click();
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
  });

  it('does not force-collapse when streaming ends (user-open persists past true → false)', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    // User clicks to keep it open (already open, but the click captures intent)
    getHeader(fixture).click();
    getHeader(fixture).click(); // toggle back to expanded
    fixture.detectChanges();
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
  });

  it('does not force-collapse on true → false when user explicitly collapsed before streaming ended', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    getHeader(fixture).click(); // user collapses mid-stream
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
  });

  it('closes when the answer starts, and takes reasoning that still arrives while open', () => {
    const fixture = makeFixture();
    const host = fixture.componentInstance;
    host.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    host.answered.set(true);
    host.durationMs.set(4000);
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
    expect(getEl(fixture).getAttribute('data-streaming')).toBe('false');
    expect(getLabelText(fixture)).toBe('Thought for 4s');
    // A reader who opens it now keeps it open, through more text and the end.
    getHeader(fixture).click();
    host.content.set('I considered the problem. And again.');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('And again.');
    host.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    expect(getLabelText(fixture)).toBe('Thought for 4s');
  });

  it('stays open through a later step for a reader who opened it', () => {
    const fixture = makeFixture();
    getHeader(fixture).click();
    fixture.detectChanges();
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-2'));
    fixture.detectChanges();
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-2', 'success'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
  });

  it.each([
    [3, 5000, 'Thought for 5s · 3 steps'],
    [3, undefined, '3 steps'],
    [1, 5000, 'Thought for 5s'],
  ])('labels %s steps and %s ms as %s', (steps, durationMs, label) => {
    const fixture = makeFixture();
    fixture.componentInstance.steps.set(steps);
    fixture.componentInstance.durationMs.set(durationMs);
    fixture.detectChanges();
    expect(getLabelText(fixture)).toBe(label);
  });

  it('does not open by itself for a later step, whose controls are below it', () => {
    const fixture = makeFixture();
    const host = fixture.componentInstance;
    host.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
    // The first step calls its tool, and the next one thinks and answers.
    const next = streamingDelivery('reasoning-2');
    for (const [answered, delivery, steps] of [
      [true, streamingDelivery('reasoning-1'), 1],
      [false, next, 2],
      [true, next, 2],
    ] as const) {
      host.answered.set(answered);
      host.delivery.set(delivery);
      host.steps.set(steps);
      fixture.detectChanges();
      expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
      expect(getEl(fixture).getAttribute('data-streaming')).toBe(String(!answered));
    }
  });

  it('auto-resets to expanded when streaming re-engages on a follow-up turn', () => {
    const fixture = makeFixture();
    // Round 1: streaming → user collapses → streaming ends
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-1'));
    fixture.detectChanges();
    getHeader(fixture).click();
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'success'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('false');
    // Round 2: streaming re-engages — should auto-expand again
    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-2'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-expanded')).toBe('true');
  });

  it('renders the content body inside chat-streaming-md when expanded', () => {
    const fixture = makeFixture();
    fixture.componentInstance.defaultExpanded.set(true);
    fixture.detectChanges();
    const md = fixture.nativeElement.querySelector('chat-reasoning chat-streaming-md');
    expect(md).not.toBeNull();
  });

  it('binds reasoning markdown to delivery with the reasoning generation suffix', () => {
    const fixture = makeFixture();
    fixture.componentInstance.content.set('first\n\nsecond');
    fixture.componentInstance.delivery.set(streamingDelivery('step-2'));
    fixture.detectChanges();

    const md = fixture.debugElement.query(By.directive(ChatStreamingMdComponent));
    expect(md.componentInstance.document()).toEqual({
      generation: 'step-2:reasoning',
      phase: 'streaming',
      content: 'first\n\nsecond',
    });
  });

  it('derives reasoning UI streaming state only from delivery phase', () => {
    const fixture = makeFixture();
    fixture.componentInstance.delivery.set(completeDelivery('reasoning-1', 'paused'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-streaming')).toBe('false');

    fixture.componentInstance.delivery.set(streamingDelivery('reasoning-2'));
    fixture.detectChanges();
    expect(getEl(fixture).getAttribute('data-streaming')).toBe('true');
    expect(getLabelText(fixture)).toContain('Thinking');
  });
});
