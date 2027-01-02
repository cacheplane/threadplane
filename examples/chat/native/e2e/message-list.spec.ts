import { test } from './fixtures';
import { assertIndexedPayload, historyFor } from './transcript';
import { expect, type Locator } from '@playwright/test';
import assert from 'node:assert/strict';

test('installed React transcript follows only while pinned and resets on selection', async ({
  page,
  retainedConsumer,
}) => {
  test.setTimeout(300_000);
  const { startProofServer, threadEnvelope } = await import(
    '../tooling/proof-server.mjs'
  );
  const { startCheckedServer } =
    await import('../tooling/retained-build.mjs');
  const saved = Array.from({ length: 24 }, (_, i) => ({
    id: `saved-${i}`,
    type: 'ai',
    content:
      i === 23
        ? 'Final saved answer.'
        : `Saved paragraph ${i}.\n\n${'A restored conversation needs room to read. '.repeat(
            12
          )}`,
    ...(i === 23
      ? { reasoning: 'A long retained explanation.\n\n'.repeat(30) }
      : {}),
  }));
  const rows = [
    threadEnvelope('a', 'Conversation A'),
    threadEnvelope('b', 'Conversation B'),
  ];
  const search = (title = 'Conversation A') => ({
    method: 'POST',
    path: '/api/threads/search',
    payload: { limit: 50, offset: 0 },
    body: [threadEnvelope('a', title), rows[1]],
  });
  const lookup = (id: string) => ({
    method: 'GET',
    path: `/api/threads/${id}`,
    body: rows[id === 'a' ? 0 : 1],
  });
  const history = historyFor(saved);
  const replies = (index: number, length = 12) => ({
    event: 'values',
    data: {
      messages: [
        ...saved,
        ...Array.from({ length: index }, (_, i) => ({
          id: `reply-${i + 1}`,
          type: 'ai',
          content: `Reply ${
            i + 1
          }.\n\n${'A streamed response grows the transcript. '.repeat(length)}`,
        })),
      ],
    },
  });
  const run = (index: number) => ({
    method: 'POST',
    path: '/api/threads/a/runs/stream',
    holdHeaders: true,
    holdBody: true,
    events: [
      replies(index),
      // The second reply grows again, after a release.
      ...(index === 2 ? [{ ...replies(index, 60), hold: true }] : []),
    ],
    assertPayload: assertIndexedPayload(index),
  });
  const backend = await startProofServer([
    search(),
    lookup('a'),
    history('a'),
    run(1),
    run(2),
    run(3),
    search('Renamed A'),
    lookup('b'),
    history('b'),
    lookup('a'),
    history('a'),
  ]);
  let server: Awaited<ReturnType<typeof startCheckedServer>> | undefined;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const geometry = (list: Locator) =>
    list.evaluate((el) => ({
      top: el.scrollTop,
      height: el.scrollHeight,
      viewport: el.clientHeight,
      gap: el.scrollHeight - el.clientHeight - el.scrollTop,
    }));
  const bottom = async (list: Locator) =>
    expect.poll(async () => (await geometry(list)).gap).toBeLessThanOrEqual(1);
  try {
    server = await startCheckedServer({
      retained: retainedConsumer,
      target: backend.origin + '/api',
    });
    const origin = server.url;
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      errors.push(`Unexpected external request: ${route.request().url()}`);
      return route.abort();
    });
    await page.goto(server.url);
    await page
      .getByRole('button', { name: 'Conversation A', exact: true })
      .click();
    const list = page.getByRole('region', {
      name: 'Conversation messages',
      exact: true,
    });
    await expect
      .poll(async () => {
        const g = await geometry(list);
        return g.height - g.viewport;
      })
      .toBeGreaterThan(1000);
    await expect(list).toHaveClass(/tp-chat-list/);
    await bottom(list);
    const initialViewport = page.viewportSize();
    assert.ok(initialViewport);
    const beforeResize = await geometry(list);
    const regionBeforeResize = await list.elementHandle();
    const rowBeforeResize = await list
      .getByRole('article')
      .first()
      .elementHandle();
    assert.ok(regionBeforeResize);
    assert.ok(rowBeforeResize);
    await page.setViewportSize({
      ...initialViewport,
      height: initialViewport.height - 200,
    });
    await expect
      .poll(async () => (await geometry(list)).viewport)
      .toBeLessThan(beforeResize.viewport - 32);
    expect((await geometry(list)).height).toBe(beforeResize.height);
    await bottom(list);
    await page.setViewportSize(initialViewport);
    await bottom(list);
    await list.evaluate((el) => {
      el.scrollTop = 100;
      el.dispatchEvent(new Event('scroll'));
    });
    for (const height of [
      initialViewport.height - 200,
      initialViewport.height,
    ]) {
      await page.setViewportSize({ ...initialViewport, height });
      await list.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      );
      expect((await geometry(list)).top).toBe(100);
      expect(await regionBeforeResize.evaluate((el) => el.isConnected)).toBe(
        true
      );
      expect(await rowBeforeResize.evaluate((el) => el.isConnected)).toBe(true);
    }
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    await bottom(list);
    const disclosure = list.getByRole('button', {
      name: 'Show reasoning',
      exact: true,
    });
    // Growth is followed while pinned, but the reader's own press keeps the
    // button where it is.
    const place = () =>
      disclosure.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const pressed = await place();
    await disclosure.click();
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    await list.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    expect(await place()).toBe(pressed);
    await disclosure.click();
    await page.getByLabel('Message', { exact: true }).focus();
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    await bottom(list);
    await disclosure.evaluate((el) => (el as HTMLButtonElement).click());
    await bottom(list);
    await disclosure.evaluate((el) => (el as HTMLButtonElement).click());
    await bottom(list);
    await list.evaluate((el) => {
      el.scrollTop = 100;
      el.dispatchEvent(new Event('scroll'));
    });
    await disclosure.evaluate((el) => (el as HTMLButtonElement).click());
    await list.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
    expect((await geometry(list)).top).toBe(100);
    await list
      .getByRole('button', { name: 'Show reasoning', exact: true })
      .evaluate((el) => (el as HTMLButtonElement).click());
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    await bottom(list);
    const original = await list.elementHandle();
    const first = await list.getByRole('article').first().elementHandle();
    assert.ok(original);
    assert.ok(first);
    const send = async (index: number) => {
      await page
        .getByLabel('Message', { exact: true })
        .fill(`Request ${index}`);
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await backend.steps[index + 2].received;
      backend.steps[index + 2].releaseHeaders();
      await expect(
        list.getByText(`Reply ${index}.`, { exact: true })
      ).toBeVisible();
    };
    await send(1);
    await bottom(list);
    await expect.poll(() => first.evaluate((el) => el.isConnected)).toBe(true);
    backend.steps[3].releaseBody();
    await backend.steps[3].closed;
    await expect(page.getByLabel('Message', { exact: true })).toBeEnabled();
    await list.evaluate((el) => {
      el.scrollTop = 100;
      el.dispatchEvent(new Event('scroll'));
    });
    // The reader's own turn comes into view. Scrolling up again unpins it.
    await send(2);
    await bottom(list);
    await list.evaluate((el) => {
      el.scrollTop = 100;
      el.dispatchEvent(new Event('scroll'));
    });
    const { height } = await geometry(list);
    backend.steps[4].events[1].release();
    await expect
      .poll(async () => (await geometry(list)).height)
      .toBeGreaterThan(height);
    expect((await geometry(list)).top).toBe(100);
    backend.steps[4].releaseBody();
    await backend.steps[4].closed;
    await expect(page.getByLabel('Message', { exact: true })).toBeEnabled();
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    await send(3);
    await bottom(list);
    backend.steps[5].releaseBody();
    await backend.steps[5].closed;
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
    await bottom(list);
    await list.evaluate((el) => {
      el.scrollTop = 100;
    });
    await expect(page.getByRole('button', { name: 'Scroll to latest', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Renamed A', exact: true })
    ).toBeVisible();
    expect(await original.evaluate((el) => el.isConnected)).toBe(true);
    expect((await geometry(list)).top).toBe(100);
    await page
      .getByRole('button', { name: 'Conversation B', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Conversation B', exact: true })
    ).toBeVisible();
    await bottom(list);
    expect(await original.evaluate((el) => el.isConnected)).toBe(false);
    await page.getByRole('button', { name: 'Renamed A', exact: true }).click();
    await expect(list.getByRole('article')).toHaveCount(24);
    await bottom(list);
    backend.verify();
    for (const step of backend.steps)
      expect((await step.closed).finished).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server?.close();
    await backend.close();
  }
});
