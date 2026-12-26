import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import {
  ChatStreamingMdComponent,
  type StreamingMarkdownDocument,
} from './streaming-markdown.component';

@Component({
  standalone: true,
  imports: [ChatStreamingMdComponent],
  template: `<chat-streaming-md [document]="document()" />`,
})
class HostComponent {
  document = signal<StreamingMarkdownDocument>({
    generation: 'test',
    phase: 'complete',
    content: '',
  });
}

interface FinalizedRow {
  name: string;
  input: string;
  /** Expected concatenated textContent of the rendered root, trimmed and collapsed-whitespace. */
  expectedText: string;
  /** Optional CSS selector that must match at least once in the rendered DOM. */
  selectorPresent?: string;
  /** Optional CSS selector that must NOT match. */
  selectorAbsent?: string;
}

const finalizedRows: FinalizedRow[] = [
  {
    name: 'plain text no trailing newline',
    input: 'Hello',
    expectedText: 'Hello',
    selectorPresent: 'p',
  },
  {
    name: 'plain text with trailing newline',
    input: 'Hello\n',
    expectedText: 'Hello',
    selectorPresent: 'p',
  },
  {
    name: 'heading no trailing newline',
    input: '# Title',
    expectedText: 'Title',
    selectorPresent: 'h1',
  },
  {
    name: 'heading with trailing newline',
    input: '# Title\n',
    expectedText: 'Title',
    selectorPresent: 'h1',
  },
  {
    name: 'completed bold',
    input: '**bold**',
    expectedText: 'bold',
    selectorPresent: 'strong',
  },
  {
    name: 'inline code',
    input: 'Run `npm test` to verify',
    expectedText: 'Run npm test to verify',
    selectorPresent: 'code',
  },
  {
    name: 'CRLF line endings',
    input: 'Line one\r\nLine two\r\n',
    // Same as LF: the soft break is a <br>, which textContent leaves out.
    expectedText: 'Line oneLine two',
    selectorPresent: 'br',
  },
  { name: 'whitespace only', input: '   ', expectedText: '' },
  { name: 'empty string', input: '', expectedText: '', selectorAbsent: 'p' },
  {
    name: 'trailing whitespace no newline',
    input: 'Answer   ',
    expectedText: 'Answer',
    selectorPresent: 'p',
  },
];

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

describe('ChatStreamingMdComponent — finalized input variance', () => {
  it.each(finalizedRows)('$name', (row) => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.document.set({
      generation: 'test',
      phase: 'complete',
      content: row.input,
    });
    fixture.detectChanges();
    expect(normalize(fixture.nativeElement.textContent ?? '')).toBe(
      row.expectedText
    );
    if (row.selectorPresent) {
      expect(
        fixture.nativeElement.querySelector(row.selectorPresent)
      ).toBeTruthy();
    }
    if (row.selectorAbsent) {
      expect(
        fixture.nativeElement.querySelector(row.selectorAbsent)
      ).toBeNull();
    }
  });
});

interface MidStreamRow {
  name: string;
  /** Content pushed while streaming=true. */
  midStream: string;
  /** Content pushed when streaming flips to false. Defaults to midStream. */
  onFinish?: string;
  expectedText: string;
}

const midStreamRows: MidStreamRow[] = [
  {
    name: 'partial bold mid-stream then unchanged',
    midStream: '**bo',
    expectedText: '**bo',
  },
  {
    name: 'partial bold mid-stream then completed',
    midStream: '**bo',
    onFinish: '**bold**',
    expectedText: 'bold',
  },
  {
    name: 'unfinished sentence then finalized',
    midStream: 'The quick',
    onFinish: 'The quick brown fox.',
    expectedText: 'The quick brown fox.',
  },
];

describe('ChatStreamingMdComponent — mid-stream input variance', () => {
  it.each(midStreamRows)('$name', (row) => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.document.set({
      generation: 'test',
      phase: 'streaming',
      content: row.midStream,
    });
    fixture.detectChanges();
    fixture.componentInstance.document.set({
      generation: 'test',
      phase: 'complete',
      content: row.onFinish ?? row.midStream,
    });
    fixture.detectChanges();
    expect(normalize(fixture.nativeElement.textContent ?? '')).toBe(
      row.expectedText
    );
  });
});

describe('ChatStreamingMdComponent — CRLF fences', () => {
  const source = '```js\r\nfirst();\r\nsecond();\r\n```\r\nafter';
  it.each([
    ['character by character', [...source]],
    ['split between CR and LF', ['```js\r', '\nfirst();\r', '\nsecond();\r\n```\r\nafter']],
  ])('%s', (_name, chunks) => {
    const fixture = TestBed.createComponent(HostComponent);
    let content = '';
    for (const chunk of chunks) {
      content += chunk;
      fixture.componentInstance.document.set({ generation: 'test', phase: 'streaming', content });
      fixture.detectChanges();
    }
    fixture.componentInstance.document.set({ generation: 'test', phase: 'complete', content });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('pre').length).toBe(1);
    expect(element.querySelector('pre code')?.textContent).toBe('first();\nsecond();');
    expect(element.querySelector('p')?.textContent).toBe('after');
  });
});

describe('ChatStreamingMdComponent — a line with a long run of spaces', () => {
  // The parser once took a time cubic in the length of the run.
  it.each([
    ['in one piece', 60_000, Infinity],
    ['character by character', 1_000, 1],
  ])('%s', (_name, size, step) => {
    const source = `# a${' '.repeat(size)}b\n\n\`\`\`${' '.repeat(size)}\`\n\nafter`;
    const from = process.cpuUsage();
    const fixture = TestBed.createComponent(HostComponent);
    for (let at = Math.min(step, source.length); ; at += step) {
      fixture.componentInstance.document.set({
        generation: 'test',
        phase: at < source.length ? 'streaming' : 'complete',
        content: source.slice(0, at),
      });
      fixture.detectChanges();
      if (at >= source.length) break;
    }
    const { user, system } = process.cpuUsage(from);
    expect((user + system) / 1000).toBeLessThan(5_000);
    const element: HTMLElement = fixture.nativeElement;
    expect(normalize(element.querySelector('h1')?.textContent ?? '')).toBe('a b');
    expect(element.querySelectorAll('p')[1]?.textContent).toBe('after');
  }, 60_000);
});
