import { HumanMessage, isBaseMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { agUi } from './ag-ui';
import { builder } from './agent';
import { native } from './native';

export function server(transport: 'native' | 'ag-ui') {
  const graph = builder.compile({ checkpointer: new MemorySaver() });
  const parse = transport === 'native' ? native : agUi;
  return createServer(async (req, res) => {
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    try {
      if (req.method !== 'POST') throw Error('Expected POST');
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 65536) throw Error('Request too large');
        chunks.push(chunk);
      }
      if (transport === 'native' && req.url === '/threads') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ thread_id: randomUUID() }));
        return;
      }
      const run = parse(
        req.url ?? '',
        JSON.parse(Buffer.concat(chunks).toString())
      );
      const stream = await graph.stream(
        { messages: [new HumanMessage(run.message)] },
        {
          configurable: { thread_id: run.threadId },
          signal: abort.signal,
          streamMode: ['updates', 'values'],
        }
      );
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
      });
      res.write(run.start);
      for await (const [mode, data] of stream) {
        if (mode === 'values') {
          res.write(run.values(data.messages));
          continue;
        }
        for (const node of ['gather', 'packed', 'respond'] as const) {
          const messages: unknown = data[node]?.messages;
          if (!messages) continue;
          if (!Array.isArray(messages) || !messages.every(isBaseMessage))
            throw Error('Expected graph messages');
          res.write(run.update(messages, node));
        }
      }
      res.end(run.finish);
    } catch (error) {
      console.error(error);
      if (res.headersSent) res.destroy();
      else res.writeHead(400).end();
    }
  });
}
