import 'dotenv/config';
import { startServer } from '@langchain/langgraph-api/server';
import { graphs } from './langgraph.json';

// Serve the existing graph without installing the CLI's project scaffolder.
const { host, cleanup } = await startServer({
  cwd: process.cwd(),
  graphs,
  host: '127.0.0.1',
  port: 5308,
  nWorkers: 1,
});
console.log(`LangGraph API listening at http://${host}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await cleanup();
    process.exit(0);
  });
}
