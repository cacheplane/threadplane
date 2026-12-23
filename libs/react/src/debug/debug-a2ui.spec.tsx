import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  A2uiMessageReport,
  A2uiReportFinding,
} from '../devtools/a2ui-message-reports';
import { a2uiOutcome, DebugA2ui } from './debug-a2ui';

function finding(over: Partial<A2uiReportFinding> = {}): A2uiReportFinding {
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

function report(over: Partial<A2uiMessageReport> = {}): A2uiMessageReport {
  return {
    key: 'k1',
    label: 'Message 1',
    status: 'checked',
    findings: [],
    omitted: 0,
    ...over,
  };
}

const show = (reports: readonly A2uiMessageReport[]) =>
  render(<DebugA2ui reports={reports} />).container;
const clean = (node: Element | null | undefined) =>
  node?.textContent?.replace(/\s+/g, ' ').trim();
const all = (el: Element, selector: string) =>
  Array.from(el.querySelectorAll(selector)).map(clean);
const outcome = (el: Element) =>
  clean(el.querySelector('.tp-debug__a2ui-outcome'));

describe('DebugA2ui', () => {
  afterEach(cleanup);

  it('shows everything about a finding of a rejected message, in order', () => {
    const el = show([report({ findings: [rejectedFinding] })]);
    expect(clean(el.querySelector('h3'))).toBe('Message 1');
    expect(outcome(el)).toBe('Not drawn');
    const item = el.querySelector('.tp-debug__a2ui-finding') as HTMLElement;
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
    const el = show([report({ findings: [warning] })]);
    expect(outcome(el)).toBe('Drawn, 1 warning');
    const item = el.querySelector('.tp-debug__a2ui-finding') as HTMLElement;
    expect(Array.from(item.children).map(clean)).toEqual([
      '! Warning · UNKNOWN_CHILD',
      'Validation failed.',
    ]);
    expect(clean(item.querySelector('[aria-hidden="true"]'))).toBe('!');
  });

  it('says a clean message was drawn', () => {
    const el = show([report()]);
    expect(outcome(el)).toBe('Drawn');
    expect(el.textContent).toContain('No problems found.');
  });

  it('shows a streaming message as streaming', () => {
    const el = show([report({ status: 'streaming' })]);
    expect(outcome(el)).toBe('Streaming…');
    expect(el.textContent).not.toContain('No problems found.');
  });

  it('says how many findings are left out', () => {
    const el = show([report({ findings: [warning], omitted: 10 })]);
    expect(el.textContent).toContain('10 more findings not shown.');
    const one = show([report({ findings: [warning], omitted: 1 })]);
    expect(clean(one.querySelector('.tp-debug__a2ui-omitted'))).toBe(
      '1 more finding not shown.'
    );
  });

  it('lists reports newest first without mutating the input', () => {
    const list = [report(), report({ key: 'k2', label: 'Message 2' })];
    expect(all(show(list), 'h3')).toEqual(['Message 2', 'Message 1']);
    expect(list.map((entry) => entry.key)).toEqual(['k1', 'k2']);
  });

  it('shows markup in a message as text', () => {
    const el = show([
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

  it.each<[string, Partial<A2uiMessageReport>]>([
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
});
