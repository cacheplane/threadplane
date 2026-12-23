import { expect, type Page } from '@playwright/test';

export const AIMOCK = 'http://127.0.0.1:5342';

export type Mode = 'A2UI' | 'JSON Render' | 'Intelligent UI';

export interface ApiRequest {
  readonly path: string;
  readonly method: string;
  readonly body: Record<string, unknown>;
}

/** A page with a new conversation and an empty request log. */
export async function open(page: Page): Promise<void> {
  await page.request.post('/__reset');
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
}

/** Pick the format of the next turn in the composer. */
export async function choose(page: Page, mode: Mode): Promise<void> {
  const trigger = page
    .getByRole('group', { name: 'Generative UI format' })
    .getByRole('button');
  await trigger.click();
  await page.getByRole('option', { name: mode, exact: true }).click();
  await expect(trigger).toHaveText(mode);
}

export async function send(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Message' }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

/** Wait for the run to end: the composer offers Send again. */
export async function settled(page: Page): Promise<void> {
  await expect(
    page.getByRole('button', { name: 'Stop', exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Send', exact: true })
  ).toBeVisible();
}

/** Every /api request the page has made since the last reset. */
export async function apiRequests(page: Page): Promise<ApiRequest[]> {
  return (await page.request.get('/__requests')).json();
}

/** The requests that start a run, which is the only way to reach a model. */
export function runs(requests: readonly ApiRequest[]): ApiRequest[] {
  return requests.filter(
    (request) => request.method === 'POST' && /\/runs(\/|$)/.test(request.path)
  );
}

/**
 * aimock's journal keeps its newest 1000 requests and drops the oldest beyond
 * that (its default `journalMaxEntries`; the backend sets none). At that size
 * its length has stopped growing, so it no longer counts anything.
 */
export const MODEL_JOURNAL_CAPACITY = 1000;

/**
 * The number of completions a journal listing stands for. Throws for an
 * empty journal and for a full one: either would make "no new model call"
 * pass for the wrong reason.
 */
export function journalCalls(journal: unknown): number {
  if (!Array.isArray(journal) || journal.length === 0)
    throw new Error('The aimock journal is empty or has another shape');
  if (journal.length >= MODEL_JOURNAL_CAPACITY)
    throw new Error(
      `The aimock journal is full (${journal.length} entries), so it can no longer prove that a step made no model call`
    );
  return journal.length;
}

/** How many completions the model stand-in has served. Call it after a turn. */
export async function modelCalls(page: Page): Promise<number> {
  return journalCalls(
    await (await page.request.get(`${AIMOCK}/__aimock/journal`)).json()
  );
}

/**
 * The preference each run the page started carried, in order. A submitted
 * turn sends it as `gen_ui_mode` in its input state; a regenerated or edited
 * one sends it as run metadata.
 */
export function sentModes(requests: readonly ApiRequest[]): unknown[] {
  return runs(requests).map((request) => {
    const input = request.body['input'] as { gen_ui_mode?: unknown } | null;
    const metadata = request.body['metadata'] as {
      gen_ui_mode?: unknown;
    } | null;
    return input?.gen_ui_mode ?? metadata?.gen_ui_mode;
  });
}
