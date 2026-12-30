import { expect, test, type Page } from './fixtures/website-test';
import { installProductionReplay } from './fixtures/production-replay';

// Stand in for the network *under* the production guard. Even a regression
// that falls through to the next route cannot send a real agent request.
const origins = {
  website: 'http://127.0.0.1:4101',
  examples: 'http://127.0.0.1:4102',
  demo: 'http://127.0.0.1:4103',
  agUi: 'http://127.0.0.1:4104',
};

test.use({ serviceWorkers: 'block' });

async function sandbox(page: Page, origin: string) {
  const forwarded: string[] = [];
  const context = page.context();
  await context.route('**/*', (route) => {
    forwarded.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
  });
  const blocked = await installProductionReplay(context, origins);
  await page.goto(origin + '/');
  return { blocked, forwarded };
}

function post(page: Page, url: string, data: unknown) {
  return page.evaluate(
    async ({ url, data }) => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          body: JSON.stringify(data),
        });
        return await response.text();
      } catch {
        return null;
      }
    },
    { url, data }
  );
}

test('only page reads pass through, including when the send path drifts', async ({
  page,
}) => {
  const { blocked, forwarded } = await sandbox(page, origins.examples);
  for (const path of [
    '/new-agent',
    '/ag-ui/interrupts/agent/native',
    '/api/threads/t/runs/wait',
    '/v1/responses',
    '/agent', // real path, wrong host
    'http://127.0.0.1:4199/agent',
  ]) {
    expect(await post(page, path, {})).toBeNull();
  }
  expect(blocked).toHaveLength(6);
  expect(forwarded).toEqual([origins.examples + '/']);
});

test('canonical chat replays a LangGraph stream and captures telemetry locally', async ({
  page,
}) => {
  const { blocked, forwarded } = await sandbox(page, origins.demo);
  const thread = await post(page, '/api/threads', {});
  if (!thread) throw new Error('No thread was created');
  const { thread_id } = JSON.parse(thread);
  const stream = await post(page, `/api/threads/${thread_id}/runs/stream`, {
    assistant_id: 'chat',
    input: { messages: [{ type: 'human', content: 'say hi briefly' }] },
  });
  expect(stream).toContain('event: messages');
  expect(stream).toContain('event: values');
  expect(stream).toContain('Hi! How can I help?');
  expect(await post(page, '/api/ingest', {})).toBe('');
  expect(blocked).toEqual([]);
  expect(forwarded).toEqual([origins.demo + '/']);
});

test('the examples sidebar can load its empty directory without a deployed backend', async ({
  page,
}) => {
  const { blocked, forwarded } = await sandbox(page, origins.examples);
  expect(await post(page, '/api/threads/search', {})).toBe('[]');
  expect(await post(page, '/api/store/items/search', {})).toBe('{"items":[]}');
  expect(blocked).toEqual([]);
  expect(forwarded).toEqual([origins.examples + '/']);
});

test('preview and example telemetry stays in the browser', async ({ page }) => {
  const { blocked, forwarded } = await sandbox(page, origins.website);
  expect(await post(page, '/ingest/i/v0/e/?ip=0', {})).toBe('');
  expect(await post(page, '/api/growth/collect/v1/website', {})).toBe('');
  expect(await post(page, '/api/ingest', {})).toBe('');
  await page.goto(origins.examples + '/chat/threads/');
  expect(await post(page, '/api/ingest', {})).toBe('');
  expect(blocked).toEqual([]);
  expect(forwarded).toEqual([
    origins.website + '/',
    origins.examples + '/chat/threads/',
  ]);
});

test('a Mastra answer must match its pending reservation', async ({ page }) => {
  const { blocked, forwarded } = await sandbox(page, origins.examples);
  const path = '/runtimes/mastra/agent';
  const input = {
    threadId: 'trip',
    runId: 'initial',
    messages: [
      {
        role: 'user',
        content: 'Please reserve the North Pines campsite for 2 nights.',
      },
    ],
  };
  const initial = await post(page, path, input);
  expect(initial).toContain('on_interrupt');
  const id = initial?.match(/"id":"(initial::[^"]+)"/)?.[1];
  expect(id).toBeTruthy();
  const answer = {
    ...input,
    runId: 'second',
    resume: [
      { interruptId: id, status: 'resolved', payload: { approved: false } },
    ],
  };
  expect(
    await post(page, path, { ...answer, threadId: 'different' })
  ).toBeNull();
  expect(await post(page, path, answer)).toContain('Nothing was booked.');
  expect(await post(page, path, answer)).toBeNull();
  expect(blocked).toHaveLength(2);
  expect(forwarded).toEqual([origins.examples + '/']);
});
