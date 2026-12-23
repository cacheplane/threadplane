import { createSession } from '@threadplane/ag-ui';
import { createMessageContent } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import { createPartFeed, type PartFeed } from '../src/messages';
import { createRuntime } from '../src/runtime';

// One explicit paid run against an application-owned interactive AG-UI route.
const url = process.env.THREADPLANE_ANSWER_URL;
const prompt = process.env.THREADPLANE_ANSWER_PROMPT;
if (!url || !prompt)
  throw Error('Set THREADPLANE_ANSWER_URL and THREADPLANE_ANSWER_PROMPT.');
const session = createSession({ url, threadId: crypto.randomUUID() });
// This script projects on every session change and never waits for a lazily
// loaded tracker, so it hands the projector one: every projection has blocks.
const content = createMessageContent({
  interactive: () => true,
  parts: createMessageParts,
});
const runtime = await createRuntime();
const signal = AbortSignal.timeout(90000);
const start = performance.now();
const elapsed = () => Math.round(performance.now() - start);

// One feed per block. It compiles the source the row already holds, so no
// block reads the session or parses the message again.
async function render(feed: PartFeed, index: number) {
  const guest = runtime.open();
  let firstFrameMs: number | undefined;
  let revisions = 0;
  try {
    await feed.source.open((event) => {
      if (event.type === 'program') {
        guest.install(event.program);
        firstFrameMs ??= elapsed();
        revisions++;
      }
    }, signal);
    return { index, firstFrameMs, revisions };
  } finally {
    guest.dispose();
    feed.dispose();
  }
}

const work = new Map<
  string,
  {
    feed: PartFeed;
    result: Promise<Awaited<ReturnType<typeof render>> | Error>;
  }
>();
const observe = () => {
  const rows = content.project(session.getSnapshot());
  for (const row of rows) {
    for (const part of row.presentation.parts) {
      if (part.type !== 'interactive') continue;
      // A new epoch is a new key, so a replaced block gets a new feed.
      const key = row.id + '/' + part.key;
      let block = work.get(key);
      if (!block) {
        const feed = createPartFeed();
        block = {
          feed,
          result: render(feed, part.index).catch(
            (error) => new Error(String(error))
          ),
        };
        work.set(key, block);
      }
      block.feed.update(part);
    }
  }
};
const release = session.subscribe(observe);
try {
  const outcome = await session.submit(prompt, { signal });
  const finishedMs = elapsed();
  const results = await Promise.all(
    [...work.values()].map((block) => block.result)
  );
  const rows = content.project(session.getSnapshot());
  console.log({
    outcome,
    finishedMs,
    parts: rows
      .filter((row) => row.role === 'assistant')
      .map((row) => row.presentation.parts.map((p) => p.type)),
    blocks: results,
  });
  if (
    outcome !== 'success' ||
    results.some((result) => result instanceof Error)
  )
    process.exitCode = 1;
} finally {
  release();
  content.dispose();
  session.dispose();
}
