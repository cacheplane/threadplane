// libs/angular/chat/src/lib/streaming/streaming-markdown.code-title.spec.ts
//
// A fenced code block's `title="..."` meta heads the block. The info string
// streams in character by character, so the header must never show a partial
// title, and the block must keep its element as the opener completes.
import { describe, it, expect, beforeEach } from 'vitest';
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
    phase: 'streaming',
    content: '',
  });
}

const source = 'Here:\n\n```ts title="src/a.ts" {1}\nconst a = 1;\n```\n\nDone.\n';

describe('ChatStreamingMdComponent — code block title', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<HostComponent>>;
  let el: HTMLElement;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    el = fixture.nativeElement as HTMLElement;
  });
  const show = (content: string, phase: StreamingMarkdownDocument['phase'] = 'streaming') => {
    fixture.componentInstance.document.set({ generation: 'test', phase, content });
    fixture.detectChanges();
  };
  const titles = () =>
    [...el.querySelectorAll('.chat-md-code__title')].map((node) => node.textContent);

  for (const size of [1, 2, 3, 5, 8]) {
    it(`never shows a partial title when the opener arrives in chunks of ${size}`, () => {
      let pre: Element | null = null;
      for (let end = size; end < source.length + size; end += size) {
        show(source.slice(0, end));
        const seen = titles();
        expect(seen.length, source.slice(0, end)).toBeLessThanOrEqual(1);
        if (seen.length) expect(seen[0], source.slice(0, end)).toBe('src/a.ts');
        // Once the block has its body, its element is stable.
        if (el.querySelector('pre code')?.textContent) {
          pre ??= el.querySelector('pre');
          expect(el.querySelector('pre')).toBe(pre);
        }
      }
      show(source, 'complete');
      expect(titles()).toEqual(['src/a.ts']);
      expect(el.querySelector('.chat-md-code__title + pre code')?.textContent).toBe('const a = 1;');
      expect(el.querySelector('.chat-md-code__copy')).not.toBeNull();
    });
  }

  it('shows the title as soon as the opener line names it', () => {
    show('```ts title="a.ts"\n');
    expect(titles()).toEqual(['a.ts']);
  });

  it('ignores other meta', () => {
    show('```ts {1,3} showLineNumbers\nconst a = 1;\n```\n', 'complete');
    expect(titles()).toEqual([]);
    expect(el.textContent).not.toContain('showLineNumbers');
  });
});
