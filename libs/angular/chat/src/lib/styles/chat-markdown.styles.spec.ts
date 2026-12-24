// libs/angular/chat/src/lib/styles/chat-markdown.styles.spec.ts
import { afterEach, describe, expect, it } from 'vitest';
import { CHAT_MARKDOWN_STYLES } from './chat-markdown.styles';

// The shape Angular renders: each block is the only child of its chat-md-* host.
const host = document.createElement('div');
const render = (html: string) => {
  host.innerHTML = `<style>${CHAT_MARKDOWN_STYLES}</style><chat-streaming-md><chat-md-children>${html}</chat-md-children></chat-streaming-md>`;
  document.body.append(host);
  return (selector: string, side: 'marginTop' | 'marginBottom') =>
    [...host.querySelectorAll(selector)].map((el) => getComputedStyle(el)[side]);
};

describe('CHAT_MARKDOWN_STYLES block spacing', () => {
  afterEach(() => host.remove());

  it('separates paragraphs and leaves none after the last one', () => {
    const margins = render(
      '<chat-md-paragraph><p>a</p></chat-md-paragraph><chat-md-paragraph><p>b</p></chat-md-paragraph>',
    );
    expect(margins('p', 'marginBottom').map(parseFloat)).toEqual([0.75, 0]);
  });

  it('keeps the space above every heading but the first', () => {
    const margins = render(
      '<chat-md-heading><h2>a</h2></chat-md-heading><chat-md-heading><h2>b</h2></chat-md-heading>',
    );
    expect(margins('h2', 'marginTop').map(parseFloat)).toEqual([0, 1.25]);
  });
});
