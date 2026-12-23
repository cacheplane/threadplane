import { Component, effect, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ɵa2uiMessageReports,
  ɵremoveA2uiMessageReport,
  ɵwriteA2uiMessageReport,
  type ɵA2uiMessageReport,
  type ɵA2uiReportFinding,
} from '@threadplane/angular/chat/shared';
import { mockAgent } from '../testing/mock-agent';
import { ChatDebugComponent } from '../../../debug/public-api';
import {
  A2uiInspectorComponent,
  a2uiOutcome,
} from '../../../debug/src/lib/compositions/chat-debug/inspectors/a2ui-inspector.component';

function finding(over: Partial<ɵA2uiReportFinding> = {}): ɵA2uiReportFinding {
  return {
    severity: 'error',
    code: 'VALIDATION_FAILED',
    text: 'Validation failed.',
    path: '/',
    ...over,
  };
}

const rejectedFinding = finding({
  path: '/updateComponents/components/1/foo',
  line: 2,
  surfaceId: 's',
  componentId: 't',
  source: '{"version":"1.0"}',
});
const warning = finding({ severity: 'warning', code: 'UNKNOWN_CHILD' });

function report(over: Partial<ɵA2uiMessageReport> = {}): ɵA2uiMessageReport {
  return {
    key: 'k1',
    label: 'Message 1',
    status: 'checked',
    findings: [],
    omitted: 0,
    ...over,
  };
}

function render(reports: readonly ɵA2uiMessageReport[]): HTMLElement {
  const fixture = TestBed.createComponent(A2uiInspectorComponent);
  fixture.componentRef.setInput('reports', reports);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const clean = (node: Element | null | undefined) =>
  node?.textContent?.replace(/\s+/g, ' ').trim();
const all = (el: Element, selector: string) =>
  Array.from(el.querySelectorAll(selector)).map(clean);
const outcome = (el: Element) => clean(el.querySelector('.a2ui__outcome'));

describe('chat-debug A2UI tab', () => {
  it('shows everything about a finding of a rejected message, in order', () => {
    const el = render([report({ findings: [rejectedFinding] })]);
    expect(clean(el.querySelector('h4'))).toBe('Message 1');
    expect(outcome(el)).toBe('Not drawn');
    const item = el.querySelector('.a2ui__finding') as HTMLElement;
    expect(Array.from(item.children).map(clean)).toEqual([
      '✕ Error · VALIDATION_FAILED · line 2 · surface "s" · component "t"',
      '/updateComponents/components/1/foo',
      'Validation failed.',
      '{"version":"1.0"}',
    ]);
    expect(item.querySelector('pre')?.textContent).toBe('{"version":"1.0"}');
    expect(clean(item.querySelector('[aria-hidden="true"]'))).toBe('✕');
    expect(el.textContent).not.toContain('No problems found.');
    expect(el.textContent).not.toContain('not shown');
  });

  it('leaves out the parts a finding does not have, and the root path', () => {
    const el = render([report({ findings: [warning] })]);
    expect(outcome(el)).toBe('Drawn, 1 warning');
    const item = el.querySelector('.a2ui__finding') as HTMLElement;
    expect(Array.from(item.children).map(clean)).toEqual([
      '! Warning · UNKNOWN_CHILD',
      'Validation failed.',
    ]);
    expect(clean(item.querySelector('[aria-hidden="true"]'))).toBe('!');
  });

  it('says a clean message was drawn', () => {
    const el = render([report()]);
    expect(outcome(el)).toBe('Drawn');
    expect(el.textContent).toContain('No problems found.');
  });

  it('shows a streaming message as streaming', () => {
    const el = render([report({ status: 'streaming' })]);
    expect(outcome(el)).toBe('Streaming…');
    expect(el.textContent).not.toContain('No problems found.');
  });

  it('says how many findings are left out', () => {
    const el = render([report({ findings: [warning], omitted: 10 })]);
    expect(el.textContent).toContain('10 more findings not shown.');
    const one = render([report({ findings: [warning], omitted: 1 })]);
    expect(clean(one.querySelector('.a2ui__omitted'))).toBe(
      '1 more finding not shown.'
    );
  });

  it('lists reports newest first without mutating the input', () => {
    const list = [report(), report({ key: 'k2', label: 'Message 2' })];
    expect(all(render(list), 'h4')).toEqual(['Message 2', 'Message 1']);
    expect(list.map((entry) => entry.key)).toEqual(['k1', 'k2']);
  });

  it('shows markup in a message as text', () => {
    const el = render([
      report({
        label: '<b>label</b>',
        findings: [
          finding({
            code: '<b>code</b>',
            text: '<b>text</b>',
            path: '/<b>path</b>',
            line: 1,
            surfaceId: '<b>surface</b>',
            componentId: '<b>component</b>',
            source: '<b>source</b>',
          }),
        ],
      }),
    ]);
    for (const word of [
      'label',
      'code',
      'text',
      'path',
      'surface',
      'component',
      'source',
    ])
      expect(el.textContent).toContain(`<b>${word}</b>`);
    expect(el.querySelector('b')).toBeNull();
  });

  it.each<[string, Partial<ɵA2uiMessageReport>]>([
    ['Streaming…', { status: 'streaming' }],
    ['Not drawn', { findings: [finding({ surfaceId: 's', line: 1 })] }],
    ['Not drawn', { findings: [finding()] }],
    ['Not drawn', { findings: [finding({ surfaceId: 's' }), finding()] }],
    [
      '1 surface not drawn',
      {
        findings: [
          finding({ surfaceId: 's' }),
          finding({ surfaceId: 's' }),
          warning,
        ],
      },
    ],
    [
      '2 surfaces not drawn',
      {
        findings: [finding({ surfaceId: 's' }), finding({ surfaceId: 'u' })],
      },
    ],
    ['Drawn, 1 warning', { findings: [warning] }],
    ['Drawn, 2 warnings', { findings: [warning, warning] }],
    // Errors come first, so what is left out of a list of warnings is warnings.
    ['Drawn, 11 warnings', { findings: [warning], omitted: 10 }],
    ['Drawn', {}],
  ])('names the outcome %s', (expected, over) => {
    expect(a2uiOutcome(report(over))).toBe(expected);
  });

  describe('in the panel', () => {
    const clearRecord = () => {
      for (const { key } of ɵa2uiMessageReports())
        ɵremoveA2uiMessageReport(key);
    };
    beforeEach(() => {
      clearRecord();
      localStorage.clear();
    });
    afterEach(clearRecord);

    /** Writes from an effect, as a message component does, after the panel was checked. */
    @Component({
      selector: 'a2ui-report-writer',
      standalone: true,
      template: '',
    })
    class Writer {
      static readonly next = signal<ɵA2uiMessageReport | undefined>(undefined);
      constructor() {
        effect(() => {
          const next = Writer.next();
          if (next) ɵwriteA2uiMessageReport(next);
        });
      }
    }

    @Component({
      standalone: true,
      imports: [ChatDebugComponent, Writer],
      template: `<chat-debug
          [agent]="agent"
          [defaultOpen]="true"
          storageKey="chat-debug-a2ui-spec"
        /><a2ui-report-writer />`,
    })
    class Host {
      agent = mockAgent({ state: { ready: true }, checkpoints: [] });
    }

    async function mount() {
      Writer.next.set(undefined);
      const fixture = TestBed.createComponent(Host);
      fixture.detectChanges();
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      return {
        fixture,
        root,
        tabs: () => all(root, '.panel__tab'),
        active: () => clean(root.querySelector('.panel__tab.is-active')),
      };
    }

    it('offers the tab only while there is a report, and updates it without reopening the panel', async () => {
      const { fixture, root, tabs, active } = await mount();
      expect(tabs()).toEqual(['Timeline', 'State']);

      ɵwriteA2uiMessageReport(report({ findings: [rejectedFinding] }));
      fixture.detectChanges();
      expect(tabs()).toEqual(['Timeline', 'State', 'A2UI · 1']);

      root.querySelectorAll<HTMLButtonElement>('.panel__tab')[2].click();
      fixture.detectChanges();
      expect(active()).toBe('A2UI · 1');
      expect(outcome(root)).toBe('Not drawn');

      ɵremoveA2uiMessageReport('k1');
      fixture.detectChanges();
      expect(tabs()).toEqual(['Timeline', 'State']);
      expect(root.querySelector('chat-debug-a2ui-tab')).toBeNull();
      expect(active()).toBe('Timeline');
    });

    it('takes a report written during change detection, and counts only reports with errors', async () => {
      const { fixture, root, tabs } = await mount();

      Writer.next.set(report({ findings: [warning] }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(tabs()).toEqual(['Timeline', 'State', 'A2UI']);
      root.querySelectorAll<HTMLButtonElement>('.panel__tab')[2].click();
      fixture.detectChanges();
      expect(all(root, '.a2ui__outcome')).toEqual(['Drawn, 1 warning']);

      Writer.next.set(
        report({
          key: 'k2',
          label: 'Message 2',
          findings: [rejectedFinding, rejectedFinding],
        })
      );
      fixture.detectChanges();
      await fixture.whenStable();
      expect(tabs()).toEqual(['Timeline', 'State', 'A2UI · 1']);
      expect(all(root, '.a2ui__outcome')).toEqual([
        'Not drawn',
        'Drawn, 1 warning',
      ]);
    });

    it('puts the tab last, after Decisions', async () => {
      const { fixture, tabs } = await mount();
      ɵwriteA2uiMessageReport(report());
      fixture.componentInstance.agent.decisions.set([]);
      fixture.detectChanges();
      expect(tabs()).toEqual(['Timeline', 'State', 'Decisions', 'A2UI']);
    });
  });
});
