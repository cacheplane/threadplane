import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ClientToolSpec } from '@threadplane/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  liveSession,
  settled,
  startLiveBackend,
  type LiveBackend,
} from './backend';

/**
 * Model decisions against the decisions graph: before the chat model runs, a
 * decision model chooses which declared components the run may offer, and
 * the graph writes the record to the `decisions` state key. Both models are
 * replayed from the example's recorded fixtures.
 */
let backend: LiveBackend;
const sessions: { dispose(): Promise<void> }[] = [];
const track = <S extends { dispose(): Promise<void> }>(session: S): S => {
  sessions.push(session);
  return session;
};

const FIXTURES = 'cockpit/langgraph/decisions/angular/e2e/fixtures';

beforeAll(async () => {
  backend = await startLiveBackend({
    python: 'cockpit/langgraph/decisions/python',
    graph: 'decisions',
    fixtures: [`${FIXTURES}/decisions.json`],
    decisionFixtures: `${FIXTURES}/decisions`,
  });
});
afterAll(async () => {
  await Promise.allSettled(sessions.map((session) => session.dispose()));
  await backend?.stop();
});

/** The four components the example's browser declares, as the graph's tests read them. */
const catalog = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../cockpit/langgraph/decisions/python/tests/client_tools.json'
    ),
    'utf8'
  )
) as ClientToolSpec[];
const WEATHER = 'What is the weather at SFO right now?';

describe('a decision recorded during a run', () => {
  it('is in the snapshot, and a reload of the thread shows the same record', async () => {
    const session = track(liveSession(backend));
    session.clientTools?.setCatalog(catalog);
    expect(await session.submit(WEATHER)).toBe('success');
    const snapshot = await settled(
      session,
      (entry) => entry.status === 'idle'
    );
    expect(snapshot.decisions).toHaveLength(1);
    const [record] = snapshot.decisions ?? [];
    expect(record).toMatchObject({
      name: 'choose-components',
      version: '1',
      site: 'run',
      outcome: { status: 'acted' },
    });
    expect(record.outcome.selected).toContain('weather_card');

    const reloaded = track(
      liveSession(backend, { threadId: session.threadId })
    );
    await reloaded.load?.();
    expect(reloaded.getSnapshot().decisions?.map((entry) => entry.id)).toEqual(
      [record.id]
    );
  });
});
