import { randomUUID } from 'node:crypto';
const zones = {
  'San Francisco': 'America/Los_Angeles',
  'New York': 'America/New_York',
  London: 'Europe/London',
  Lisbon: 'Europe/Lisbon',
  Tokyo: 'Asia/Tokyo',
  Berlin: 'Europe/Berlin',
  Sydney: 'Australia/Sydney',
  Chicago: 'America/Chicago',
};
const formatters = Object.fromEntries(
  Object.entries(zones).map(([city, timeZone]) => [
    city,
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
  ])
);

const localDates = Object.fromEntries(
  Object.entries(zones).map(([city, timeZone]) => [
    city,
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }),
  ])
);

export async function POST(req: Request) {
  try {
    const reader = req.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    let body = '';
    const decoder = new TextDecoder();
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32768) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    const { threadId, runId, messages } = JSON.parse(body);
    const { date, hour, cities, mode } = JSON.parse(
      messages.reverse().find((m: { role: string }) => m.role === 'user')
        .content
    );
    if (
      ![threadId, runId, date, mode].every(
        (v) => typeof v === 'string' && v.trim()
      ) ||
      !['local', 'hours', 'stream'].includes(mode) ||
      !Array.isArray(cities) ||
      cities.length !== 3 ||
      new Set(cities).size !== 3 ||
      !cities.every((c) => typeof c === 'string' && Object.hasOwn(zones, c)) ||
      !Number.isInteger(hour) ||
      hour < 0 ||
      hour > 23 ||
      !/^\d{4}-\d\d-\d\d$/.test(date)
    )
      throw Error();
    const when = (h: number) =>
      new Date(date + 'T' + String(h).padStart(2, '0') + ':00:00Z');
    const stamp = when(hour).toISOString();
    if (stamp.slice(0, 10) !== date) throw Error();
    const rows = cities.map((city) => {
      const format = (h: number) => formatters[city].format(when(h));
      return {
        city,
        date: localDates[city].format(when(hour)),
        time: format(hour),
        hours: Array.from({ length: 24 }, (_, h) => +format(h).slice(0, 2)),
      };
    });
    const available = (h: number) =>
      rows.filter((r) => r.hours[h] >= 9 && r.hours[h] < 18).length;
    const count = available(hour);

    const chunks: string[] = [];
    const send = (type: string, data: object) =>
      chunks.push('data: ' + JSON.stringify({ type, ...data }) + '\n\n');
    send('RUN_STARTED', { threadId, runId });
    if (mode === 'local') {
      const toolCallId = randomUUID();
      send('TOOL_CALL_START', {
        toolCallId,
        toolCallName: 'local_time',
        parentMessageId: randomUUID(),
      });
      send('TOOL_CALL_ARGS', { toolCallId, delta: JSON.stringify({ stamp }) });
      send('TOOL_CALL_END', { toolCallId });
    } else if (mode === 'hours') {
      send('STATE_SNAPSHOT', { snapshot: { stamp, rows: [], count: 0 } });
      for (const row of rows)
        send('STATE_DELTA', {
          delta: [{ op: 'add', path: '/rows/-', value: row }],
        });
      send('STATE_DELTA', {
        delta: [{ op: 'replace', path: '/count', value: count }],
      });
    } else {
      const messageId = randomUUID();
      send('TEXT_MESSAGE_START', { messageId, role: 'assistant' });
      const candidates = Array.from({ length: 24 }, (_, h) => h).filter(
        (h) => available(h) === 3
      );
      const parts = [
        ...rows.map(
          (r) =>
            r.city +
            ' · ' +
            r.time +
            (r.date !== date ? ' · ' + r.date : '') +
            '\n'
        ),
        '\n',
        candidates.length
          ? 'Shared hours (UTC): ' +
            candidates
              .map((h) => String(h).padStart(2, '0') + ':00')
              .join(', ') +
            '.'
          : 'No full hour overlaps across all three cities.',
      ];
      for (const delta of parts)
        send('TEXT_MESSAGE_CONTENT', { messageId, delta });
      send('TEXT_MESSAGE_END', { messageId });
    }
    send('RUN_FINISHED', { threadId, runId });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async pull(controller) {
        const chunk = chunks.shift();
        if (!chunk) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(chunk));
        if (mode === 'stream')
          await new Promise((resolve) => setTimeout(resolve, 125));
      },
    });
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response(null, { status: 400 });
  }
}
