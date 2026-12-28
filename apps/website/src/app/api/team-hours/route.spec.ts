// @vitest-environment node
import { it, expect } from 'vitest';
import { POST } from './route';
async function send(
  mode: string,
  hour = 16,
  date = '2026-01-10',
  cities = ['New York', 'London', 'Tokyo']
) {
  const content = JSON.stringify({
    mode,
    date,
    cities,
    hour,
  });
  return POST(
    new Request('http://localhost/api/team-hours', {
      method: 'POST',
      body: JSON.stringify({
        threadId: 't',
        runId: 'r',
        messages: [{ role: 'user', content }],
      }),
    })
  );
}
it('streams a snapshot and patches for the selected hour', async () => {
  const response = await send('hours');
  const events = (await response.text())
    .trim()
    .split('\n\n')
    .map((line) => JSON.parse(line.slice(6)));
  expect(events.map((e) => e.type)).toEqual([
    'RUN_STARTED',
    'STATE_SNAPSHOT',
    ...Array(4).fill('STATE_DELTA'),
    'RUN_FINISHED',
  ]);
  expect(events[2].delta[0].value.time).toBe('11:00');
  expect(events[5].delta[0].value).toBe(2);
});
it('passes UTC to the client tool', async () => {
  expect(await (await send('local')).text()).toContain(
    '2026-01-10T16:00:00.000Z'
  );
});
it('rejects invalid hours and modes', async () => {
  expect((await send('hours', 24)).status).toBe(400);
  expect((await send('other')).status).toBe(400);
});
it('identifies date changes and respects summer offsets', async () => {
  const response = await send('hours', 16, '2026-07-01');
  const rows = (await response.text())
    .trim()
    .split('\n\n')
    .slice(2, 5)
    .map((line) => JSON.parse(line.slice(6)).delta[0].value);
  expect(rows[0]).toMatchObject({
    city: 'New York',
    time: '12:00',
    date: '2026-07-01',
  });
  expect(rows[2]).toMatchObject({
    city: 'Tokyo',
    time: '01:00',
    date: '2026-07-02',
  });
});
it('rejects rolled-over dates and duplicate cities', async () => {
  expect((await send('hours', 16, '2026-02-30')).status).toBe(400);
  expect(
    (await send('hours', 16, '2026-02-28', ['London', 'London', 'Berlin']))
      .status
  ).toBe(400);
});
