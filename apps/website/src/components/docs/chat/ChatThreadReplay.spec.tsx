import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { getDocByPath } from '../../../lib/docs';
import {
  INSTALL_COMMANDS,
  REACT_INSTALL_COMMANDS,
} from '../../../lib/installation';
import { ChatThreadReplay } from './ChatThreadReplay';

const website = resolve(__dirname, '../../../..');
afterEach(cleanup);

it.each(['angular', 'react'] as const)(
  'shows the same %s thread for the first two runs and a new one after refresh',
  (framework) => {
    const doc = getDocByPath(
      `/docs/${framework}/chat/getting-started/quickstart`
    );
    const commands =
      framework === 'angular' ? INSTALL_COMMANDS : REACT_INSTALL_COMMANDS;
    expect(doc?.body).toContain(commands.langgraph);
    expect(doc?.body).toContain(
      `<ChatThreadReplay framework="${framework}" />`
    );
    const { getByRole, container } = render(
      <ChatThreadReplay framework={framework} />
    );
    const select = (name: string) => {
      fireEvent.click(getByRole('radio', { name }));
      const src = getByRole('img').getAttribute('src')!;
      expect(src).toContain(`/screenshots/quickstart/${framework}-trip-`);
      const png = readFileSync(resolve(website, 'public', src.slice(1)));
      expect(png.readUInt32BE(16)).toBe(832);
      expect(png.readUInt32BE(20)).toBe(framework === 'angular' ? 1008 : 800);
      return {
        src,
        ids: Array.from(
          container.querySelectorAll('code em'),
          (el) => el.textContent
        ),
      };
    };
    const first = select('First message');
    expect(first.ids).toHaveLength(1);
    const follow = select('Follow-up');
    expect(follow.src).not.toBe(first.src);
    expect(follow.ids).toEqual([first.ids[0], first.ids[0]]);
    const fresh = select('After refresh');
    expect(fresh.src).not.toBe(follow.src);
    expect(fresh.ids).toHaveLength(1);
    expect(fresh.ids).not.toEqual(first.ids);
  }
);

it('ships the graph and assistant config from the LangGraph walkthrough', () => {
  const guide = getDocByPath(
    '/docs/react/langgraph/getting-started/quickstart'
  );
  for (const filename of ['graph.py', 'langgraph.json']) {
    const body = readFileSync(
      resolve(website, 'public/quickstart/trip', filename),
      'utf8'
    );
    expect(guide?.body).toContain(body.trim());
    for (const framework of ['angular', 'react']) {
      const doc = getDocByPath(
        `/docs/${framework}/chat/getting-started/quickstart`
      );
      expect(doc?.body).toContain(`href="/quickstart/trip/${filename}"`);
      expect(doc?.body).toContain("assistantId: 'trip'");
    }
  }
});
