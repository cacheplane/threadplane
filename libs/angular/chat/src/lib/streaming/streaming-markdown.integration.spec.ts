// libs/angular/chat/src/lib/streaming/streaming-markdown.integration.spec.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import {
  ChatStreamingMdComponent,
  type StreamingMarkdownDocument,
} from './streaming-markdown.component';
import {
  ChatMathRenderer,
  provideChatMath,
} from '@threadplane/angular/chat/math';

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

const samples: {
  name: string;
  markdown: string;
  assertDom: (el: HTMLElement) => void;
}[] = [
  {
    name: 'paragraph',
    markdown: 'Hello world.\n',
    assertDom: (el) =>
      expect(el.querySelector('p')?.textContent?.trim()).toBe('Hello world.'),
  },
  {
    name: 'h1 heading',
    markdown: '# Title\n',
    assertDom: (el) =>
      expect(el.querySelector('h1')?.textContent?.trim()).toBe('Title'),
  },
  {
    name: 'unordered list',
    markdown: '- a\n- b\n\n',
    assertDom: (el) => {
      expect(el.querySelector('ul')).toBeTruthy();
      expect(el.querySelectorAll('ul > li')).toHaveLength(2);
    },
  },
  {
    name: 'fenced code block',
    markdown: '```ts\nconst x = 1;\n```\n',
    assertDom: (el) => {
      const code = el.querySelector('pre code') as HTMLElement;
      expect(code?.className).toBe('language-ts');
      expect(code?.textContent).toBe('const x = 1;');
    },
  },
  {
    name: 'inline emphasis + strong + code',
    markdown: 'A *em* and **strong** and `code`.\n',
    assertDom: (el) => {
      expect(el.querySelector('em')?.textContent?.trim()).toBe('em');
      expect(el.querySelector('strong')?.textContent?.trim()).toBe('strong');
      expect(el.querySelector('code')?.textContent).toBe('code');
    },
  },
  {
    name: 'link',
    markdown: 'See [docs](https://example.com).\n',
    assertDom: (el) => {
      const a = el.querySelector('a') as HTMLAnchorElement;
      expect(a.getAttribute('href')).toBe('https://example.com');
      expect(a.textContent?.trim()).toBe('docs');
    },
  },
  {
    name: 'autolinks with the authored label and shared URL policy',
    markdown: 'Visit www.example.com or <ftp://example.org>.\n',
    assertDom: (el) => {
      expect(el.querySelectorAll('a')).toHaveLength(1);
      expect(el.querySelector('a')?.textContent).toBe('www.example.com');
      expect(el.querySelector('a')?.getAttribute('href')).toBe('https://www.example.com');
      expect(el.textContent).toContain('ftp://example.org');
    },
  },
  {
    name: 'links, references and citations inside another link',
    markdown: '[outer *[inner](/inner)* <https://example.org> [docs][ref] [^src]](/outer)\n\n[ref]: /docs\n\n[^src]: Source\n',
    assertDom: (el) => {
      expect(el.querySelectorAll('a')).toHaveLength(1);
      expect(el.querySelector('a')?.getAttribute('href')).toBe('/outer');
      expect(el.querySelector('a')?.textContent).toContain('outer inner https://example.org docs');
      expect(el.querySelector('a sup')?.textContent).toBe('[1]');
    },
  },
  {
    name: 'usable links within a rejected outer destination',
    markdown: '[outer *[inner](/inner)*](javascript:evil)\n',
    assertDom: (el) => {
      expect(el.querySelectorAll('a')).toHaveLength(1);
      expect(el.querySelector('em a')?.getAttribute('href')).toBe('/inner');
    },
  },
  {
    name: 'reference links with a later definition',
    markdown: 'See [guide][ref].\n\n[ref]: /docs\n',
    assertDom: (el) => {
      expect(el.querySelector('a')?.textContent).toBe('guide');
      expect(el.querySelector('a')?.getAttribute('href')).toBe('/docs');
    },
  },
  {
    name: 'image fallback for refused URLs',
    markdown: '![blocked](data:image/png;base64,AA) ![accepted](/photo.png)\n',
    assertDom: (el) => {
      expect(el.querySelectorAll('img')).toHaveLength(1);
      expect(el.querySelector('img')?.getAttribute('src')).toBe('/photo.png');
      expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('blocked');
    },
  },
  {
    name: 'escaped block and inline HTML with a soft break',
    markdown: '<div>\nexample\n</div>\n\nA <b>label</b>\ncontinues.\n',
    assertDom: (el) => {
      expect(el.querySelector('pre')?.textContent).toBe('<div>\nexample\n</div>');
      expect(el.querySelector('p')?.textContent).toContain('<b>label</b>');
      expect(el.querySelector('p br')).toBeTruthy();
      expect(el.querySelector('p b')).toBeNull();
    },
  },
  {
    name: 'inline and display source when no math renderer is provided',
    markdown: 'Inline $x$.\n\n$$\nx+y\n$$\n',
    assertDom: (el) => {
      expect(el.querySelector('p .chat-md-math--raw')?.textContent).toBe('$x$');
      expect(el.querySelector('pre.chat-md-math--raw')?.textContent).toBe('$$\nx+y\n$$');
    },
  },
  {
    name: 'left-to-right code in a right-to-left reply',
    markdown: 'مرحبا\n\n```ts\nconst value = 1;\n```\n',
    assertDom: (el) => {
      expect(el.querySelector('chat-streaming-md')?.getAttribute('dir')).toBe('auto');
      expect(el.querySelector('pre')?.dir).toBe('ltr');
      expect(el.querySelector('pre')?.tabIndex).toBe(0);
    },
  },
  {
    name: 'blockquote',
    markdown: '> hello\n> world\n\n',
    assertDom: (el) => expect(el.querySelector('blockquote')).toBeTruthy(),
  },
  {
    name: 'thematic break',
    markdown: 'before\n\n---\n\nafter\n',
    assertDom: (el) => expect(el.querySelector('hr')).toBeTruthy(),
  },
];

describe('chat-streaming-md integration', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ imports: [HostComponent] })
  );

  for (const sample of samples) {
    it(`renders ${sample.name} (whole-string)`, () => {
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.document.set({
        generation: 'test',
        phase: 'complete',
        content: sample.markdown,
      });
      fixture.detectChanges();
      sample.assertDom(fixture.nativeElement);
    });

    it(`renders ${sample.name} (chunked with per-chunk CD)`, () => {
      const fixture = TestBed.createComponent(HostComponent);
      let acc = '';
      for (const ch of sample.markdown) {
        acc += ch;
        fixture.componentInstance.document.set({
          generation: 'test',
          phase: 'streaming',
          content: acc,
        });
        fixture.detectChanges(); // per-chunk CD must work — materialize() gives new root ref when tree changes
      }
      fixture.componentInstance.document.set({
        generation: 'test',
        phase: 'complete',
        content: acc,
      });
      fixture.detectChanges();
      sample.assertDom(fixture.nativeElement);
    });
  }

  it('renders inline math as KaTeX instead of leaking raw $ delimiters', async () => {
    TestBed.configureTestingModule({
      providers: [provideChatMath(() => import('katex'))],
    });
    await TestBed.inject(ChatMathRenderer).loaded();
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.document.set({
      generation: 'test',
      phase: 'complete',
      content: 'Euler: $e^{i\\pi}+1=0$ done.\n',
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.katex')).toBeTruthy();
    expect(el.textContent).toContain('Euler:');
    expect(el.textContent).not.toContain('$e^{i');
  });
});
