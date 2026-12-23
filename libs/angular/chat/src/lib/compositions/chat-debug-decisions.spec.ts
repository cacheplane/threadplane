import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { AgentDecision } from '@threadplane/core';
import { mockAgent } from '../testing/mock-agent';
import { ChatDebugComponent } from '../../../debug/public-api';
import { DecisionsInspectorComponent } from '../../../debug/src/lib/compositions/chat-debug/inspectors/decisions-inspector.component';

function record(over: Partial<AgentDecision> = {}): AgentDecision {
  return {
    id: 'd1',
    name: 'route',
    site: 'run',
    answers: {},
    outcome: { status: 'acted' },
    at: '2026-12-20T10:00:00.000Z',
    ...over,
  };
}

function render(decisions: readonly AgentDecision[]): HTMLElement {
  const fixture = TestBed.createComponent(DecisionsInspectorComponent);
  fixture.componentRef.setInput('decisions', decisions);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('chat-debug decisions tab', () => {
  const answerLines = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.decisions__answers li')).map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim()
    );

  it('shows the empty copy', () => {
    expect(render([]).textContent).toContain(
      'No model decisions recorded on this thread.'
    );
  });

  it('renders a choice record with its choice and every option percent', () => {
    const el = render([
      record({
        version: '2',
        answers: {
          intent: {
            type: 'choice',
            choice: 'chat',
            probabilities: { chat: 0.9, search: 0.1 },
          },
        },
        outcome: { status: 'acted', selected: ['chat', 'x'] },
        model: 'm-1',
        latencyMs: 123,
      }),
    ]);
    const text = el.textContent ?? '';
    expect(text).toContain('route v2');
    expect(text).toContain('chat');
    expect(text).toContain('90%');
    expect(text).toContain('10%');
    expect(text).toContain('chat, x');
    expect(text).toContain('m-1');
    expect(text).toContain('123 ms');
    expect(text).toContain('2026-12-20T10:00:00.000Z');
    expect(el.querySelectorAll('li.decisions__row').length).toBe(1);
  });

  it('renders yes/no and score answers', () => {
    const text =
      render([
        record({
          answers: {
            ok: { type: 'yesNo', probability: 0.824 },
            tone: {
              type: 'score',
              score: 2.5,
              probabilities: { a: 0.5, b: 0.5 },
            },
          },
        }),
      ]).textContent ?? '';
    expect(text).toContain('82%');
    expect(text).toContain('2.50 · a 50% · b 50%');
  });

  // The React tab's spec expects the same text for the same record.
  it('shows each score level probability in key order, and the request id', () => {
    const el = render([
      record({
        answers: {
          depth: {
            type: 'score',
            score: 1.4,
            probabilities: { '0': 0.1, '1': 0.4, '2': NaN },
          },
        },
        model: 'm-1',
        requestId: 'req_1',
        latencyMs: 123,
      }),
    ]);
    expect(answerLines(el)).toEqual(['depth 1.40 · 0 10% · 1 40% · 2 —']);
    expect(el.querySelector('.decisions__meta')?.textContent?.trim()).toBe(
      'm-1 · req_1 · 123 ms · 2026-12-20T10:00:00.000Z'
    );
  });

  it('tolerates a score answer with no probabilities by showing its JSON', () => {
    const el = render([
      record({ answers: { q: { type: 'score', score: 1 } as never } }),
    ]);
    expect(answerLines(el)).toEqual(['q {"type":"score","score":1}']);
  });

  it('shows the status and reason of a failed record, but no reason when acted', () => {
    const failed =
      render([record({ outcome: { status: 'failed', reason: 'timeout' } })])
        .textContent ?? '';
    expect(failed).toContain('failed');
    expect(failed).toContain('timeout');
    const acted =
      render([record({ outcome: { status: 'acted', reason: 'hidden' } })])
        .textContent ?? '';
    expect(acted).not.toContain('hidden');
  });

  it('lists records newest first without mutating the input', () => {
    const list = [
      record({ id: 'a', name: 'first' }),
      record({ id: 'b', name: 'second' }),
    ];
    const el = render(list);
    const names = Array.from(el.querySelectorAll('.decisions__name')).map((n) =>
      n.textContent?.trim()
    );
    expect(names).toEqual(['second', 'first']);
    expect(list.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('tolerates an unknown answer type by showing its JSON', () => {
    const el = render([
      record({ answers: { q: { type: 'ranking', order: ['a'] } as never } }),
    ]);
    expect(answerLines(el)).toEqual(['q {"type":"ranking","order":["a"]}']);
  });

  it('tolerates a choice answer with no probabilities by showing its JSON', () => {
    const el = render([
      record({ answers: { q: { type: 'choice', choice: 'x' } as never } }),
    ]);
    expect(answerLines(el)).toEqual(['q {"type":"choice","choice":"x"}']);
  });

  it('tolerates a null answer for one id', () => {
    const el = render([
      record({
        name: 'route',
        answers: { q: null as never, r: { type: 'yesNo', probability: 0.5 } },
      }),
    ]);
    expect(answerLines(el)).toEqual(['q null', 'r 50%']);
    expect(el.querySelector('.decisions__name')?.textContent).not.toContain(
      'null'
    );
  });

  it('tolerates an outcome with no selected', () => {
    const el = render([record({ outcome: { status: 'suggested' } })]);
    expect(el.querySelector('.decisions__outcome')?.textContent?.trim()).toBe(
      'suggested'
    );
  });

  it('tolerates missing model and latency, showing only the time', () => {
    const el = render([record({ at: 'not a date' })]);
    expect(el.querySelector('.decisions__meta')?.textContent?.trim()).toBe(
      'not a date'
    );
    expect(el.textContent).not.toContain(' ms');
    const nan = render([record({ latencyMs: NaN, model: 'm' })]);
    expect(nan.querySelector('.decisions__meta')?.textContent).not.toContain(
      'NaN'
    );
  });

  it('shows a dash for a non-finite probability', () => {
    const el = render([
      record({
        answers: {
          a: { type: 'yesNo', probability: NaN },
          b: {
            type: 'choice',
            choice: 'x',
            probabilities: { x: Infinity, y: 0.5 },
          },
        },
      }),
    ]);
    expect(answerLines(el)).toEqual(['a —', 'b x · x — · y 50%']);
  });

  it('shows version 0', () => {
    expect(
      render([record({ version: '0' })]).querySelector('.decisions__name')
        ?.textContent
    ).toContain('route v0');
  });

  describe('in the panel', () => {
    it('shows no Decisions tab for a structural agent with no decisions member', async () => {
      @Component({
        standalone: true,
        imports: [ChatDebugComponent],
        template: `<chat-debug
          [agent]="agent"
          [defaultOpen]="true"
          storageKey="chat-debug-decisions-spec-bare"
        />`,
      })
      class BareHost {
        agent = {
          messages: signal<readonly unknown[]>([]),
          status: signal('idle'),
          error: signal<unknown>(undefined),
          toolCalls: signal<readonly unknown[]>([]),
          state: signal<unknown>({}),
          checkpoints: signal([]),
        };
      }
      const fixture = TestBed.createComponent(BareHost);
      fixture.detectChanges();
      await fixture.whenStable();
      const labels = Array.from(
        fixture.nativeElement.querySelectorAll('.panel__tab')
      ).map((el) => (el as HTMLElement).textContent?.trim());
      expect(labels).toEqual(['Timeline', 'State']);
      expect(labels).not.toContain('Decisions');
    });

    @Component({
      standalone: true,
      imports: [ChatDebugComponent],
      template: `<chat-debug
        [agent]="agent"
        [defaultOpen]="true"
        storageKey="chat-debug-decisions-spec"
      />`,
    })
    class Host {
      agent = mockAgent({ state: { ready: true }, checkpoints: [] });
    }

    it('offers Decisions only when decisions() is a list, and falls back when it goes away', async () => {
      const fixture = TestBed.createComponent(Host);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      const tabs = () =>
        Array.from(root.querySelectorAll('.panel__tab')).map((el) =>
          el.textContent?.trim()
        );
      const agent = fixture.componentInstance.agent;
      expect(tabs()).toEqual(['Timeline', 'State']);

      agent.decisions.set([]);
      fixture.detectChanges();
      expect(tabs()).toEqual(['Timeline', 'State', 'Decisions']);

      root.querySelectorAll<HTMLButtonElement>('.panel__tab')[2].click();
      fixture.detectChanges();
      expect(
        root.querySelector('chat-debug-decisions-tab')?.textContent
      ).toContain('No model decisions recorded on this thread.');

      agent.decisions.set(undefined);
      fixture.detectChanges();
      expect(tabs()).toEqual(['Timeline', 'State']);
      expect(root.querySelector('chat-debug-decisions-tab')).toBeNull();
      expect(
        root.querySelector('.panel__tab.is-active')?.textContent?.trim()
      ).toBe('Timeline');
    });
  });
});
