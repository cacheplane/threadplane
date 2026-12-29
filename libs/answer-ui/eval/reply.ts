import { createMarkdown } from '@threadplane/content/markdown';
import { createMessageParts } from '@threadplane/content/message-parts';
import { presentMessage } from '@threadplane/content/messages';
import { staticDelivery } from '@threadplane/core';

/** Use the same root fences, limits and prose as a completed chat message. */
export function readReply(content: string, id = 'eval') {
  const markdown = createMarkdown({ generation: id, phase: 'complete', content });
  const snapshot = markdown.getSnapshot();
  markdown.dispose();
  return presentMessage(
    { id, role: 'assistant', content, delivery: staticDelivery(id) },
    snapshot,
    createMessageParts()
  );
}

/** The parser decides what runs. Use raw offsets only to time streamed output. */
export function blocksOf(text: string): {
  source: string;
  opening?: number;
  offset: (n: number) => number | undefined;
}[] {
  const blocks = readReply(text).parts.filter((p) => p.type === 'answer-ui');
  const openings = [...text.matchAll(/^(?:```|~~~)[ \t]*(?:answer|threadplane)-ui-v1[ \t]*\r?\n/gm)];
  return blocks.filter((p) => !p.reason).map((part) => {
    const source = part.source;
    if (openings.length === blocks.length) {
      const match = openings[part.index];
      const start = match.index + match[0].length;
      const crlf = match[0].endsWith('\r\n');
      const raw = (s: string) => crlf ? s.replaceAll('\n', '\r\n') : s;
      if (text.startsWith(raw(source), start))
        return { source, opening: match.index, offset: (n: number) => start + raw(source.slice(0, n)).length };
    }
    // Mixed line endings and normalized whitespace can obscure the offset.
    return { source, offset: () => undefined };
  });
}
