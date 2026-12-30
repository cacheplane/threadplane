import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getDocByPath } from '../../../lib/docs';
import { ChatOverview, LocalChatExample } from './ChatOverview';

vi.mock('next/script', async () => {
  const { useEffect } = await import('react');
  return {
    default: function LoadedScript({ onReady }: { onReady: () => void }) {
      useEffect(onReady, [onReady]);
      return null;
    },
  };
});

afterEach(cleanup);

function renderExample(
  framework: 'angular' | 'react',
  page: 'introduction' | 'try-without-a-backend'
) {
  const doc = getDocByPath(`/docs/${framework}/chat/getting-started/${page}`);
  const overview = page === 'introduction';
  const Example = overview ? ChatOverview : LocalChatExample;
  const pattern = overview
    ? /<ChatOverview[^>]*>([\s\S]*?)<\/ChatOverview>/
    : /<LocalChatExample[^>]*>([\s\S]*?)<\/LocalChatExample>/;
  const sample = doc?.body.match(pattern)?.[1] ?? '';
  const blocks = Array.from(
    sample.matchAll(/^```tsx?[^\n]*\n([\s\S]*?)\n```/gm),
    ([, code]) => code
  );
  expect(blocks).toHaveLength(3);
  const { container, getByRole } = render(
    <Example framework={framework}>
      {blocks.map((code) => (
        <pre key={code}>{code}</pre>
      ))}
    </Example>
  );
  return {
    blocks,
    getByRole,
    preview: () => container.querySelector('tp-quickstart-chat'),
    snippet: () => container.querySelector('pre')?.textContent,
  };
}

it.each(['angular', 'react'] as const)(
  'switches the %s snippet and view without replacing the conversation until reset',
  (framework) => {
    const { blocks, getByRole, preview, snippet } = renderExample(
      framework,
      'introduction'
    );
    const chat = preview();
    expect(chat?.getAttribute('data-framework')).toBe(framework);
    expect(snippet()).toContain(
      framework === 'angular' ? '<chat [agent]' : '<Chat />'
    );
    fireEvent.click(getByRole('radio', { name: 'Custom header' }));
    expect(preview()).toBe(chat);
    expect(chat?.getAttribute('data-view')).toBe('header');
    expect(snippet()).toContain(
      framework === 'angular' ? 'chatHeader' : 'header={'
    );
    fireEvent.click(getByRole('radio', { name: 'Transcript' }));
    expect(preview()).toBe(chat);
    expect(chat?.getAttribute('data-view')).toBe('transcript');
    expect(snippet()).toContain('TextTranscript');
    fireEvent.click(getByRole('button', { name: 'Reset conversation' }));
    expect(preview()).not.toBe(chat);
    expect(preview()?.getAttribute('data-view')).toBe('chat');
    expect(snippet()).toBe(blocks[0]);
  }
);

it.each(['angular', 'react'] as const)(
  'starts a new %s session with the selected reply and resets only that session',
  (framework) => {
    const { getByRole, preview, snippet } = renderExample(
      framework,
      'try-without-a-backend'
    );
    const slow = preview();
    expect(slow?.getAttribute('data-framework')).toBe(framework);
    expect(slow?.getAttribute('data-scenario')).toBe('slow');
    expect(snippet()).toContain('fake.stopCount');
    fireEvent.click(getByRole('radio', { name: 'Instant' }));
    const instant = preview();
    expect(instant).not.toBe(slow);
    expect(instant?.getAttribute('data-scenario')).toBe('instant');
    expect(snippet()).toContain(
      framework === 'angular' ? 'delayMs: 0' : 'text: '
    );
    fireEvent.click(getByRole('radio', { name: 'Error' }));
    const error = preview();
    expect(error).not.toBe(instant);
    expect(error?.getAttribute('data-scenario')).toBe('error');
    expect(snippet()).toContain('fake.setError');
    fireEvent.click(getByRole('button', { name: 'Reset conversation' }));
    expect(preview()).not.toBe(error);
    expect(preview()?.getAttribute('data-scenario')).toBe('error');
  }
);
