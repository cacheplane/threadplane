// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function article(name: string) {
  return readFileSync(resolve(__dirname, '../../content/blog', name + '.mdx'), 'utf8');
}

const agUi = article('2026-05-21-build-fullstack-agentic-angular-apps-using-ag-ui');
const langGraph = article('2026-05-17-build-a-streaming-chat-ui-in-angular-with-langgraph');
const comparison = article('2026-08-31-what-changes-when-the-runtime-changes');

describe('Angular chat tutorial evidence', () => {
  it('shows the actual provider change between the streaming tutorials', () => {
    const diff = comparison.match(/```diff\n([\s\S]+?)\n```/)?.[1];
    if (!diff) throw new Error('Missing provider diff');
    for (const [post, omit] of [[langGraph, '+'], [agUi, '-']] as const) {
      const provider = post.match(/```ts\n([\s\S]+?)\n```/)?.[1];
      const reconstructed = diff
        .split('\n')
        .filter((line) => !line.startsWith(omit))
        .map((line) => line.slice(1))
        .join('\n');
      expect(reconstructed).toBe(provider);
    }
  });

  it('quotes a contiguous sequence of events from the Strands capture', () => {
    const capture = readFileSync(
      resolve(__dirname, '../../../../libs/ag-ui/fixtures/runtime-transcripts/strands-plain-chat.sse'),
      'utf8'
    );
    const events = agUi.match(/```text\n(data: [\s\S]+?)\n```/)?.[1];
    if (!events) throw new Error('Missing AG-UI stream excerpt');
    expect(capture).toContain(events);
  });
});
