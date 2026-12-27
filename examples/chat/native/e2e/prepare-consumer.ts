import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const root = resolve(__dirname, '../../../..');

export async function prepareConsumer(framework: 'angular' | 'react') {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'native-e2e-')));
  const directory = join(work, 'retained');
  const dispose = () => rmSync(work, { recursive: true, force: true });
  const started = performance.now();
  try {
    const { buildConsumer } = await import('../tooling/consumer.mjs');
    const { captureRetainedBuild } = await import(
      '../tooling/retained-build.mjs'
    );
    await buildConsumer({
      root,
      framework,
      assistantId: 'assistant',
      output: join(work, 'production'),
      capture: (context) => captureRetainedBuild(directory, context),
    });
    console.log(
      `Native ${framework} consumer prepared in ${Math.round(
        performance.now() - started
      )}ms`
    );
    return { directory, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Playwright runs this once before starting the React CI workers. Each worker
// validates the capture independently and keeps private output buffers.
export default async function setup() {
  const { directory, dispose } = await prepareConsumer('react');
  process.env.NATIVE_REACT_CAPTURE = directory;
  return () => {
    delete process.env.NATIVE_REACT_CAPTURE;
    dispose();
  };
}
