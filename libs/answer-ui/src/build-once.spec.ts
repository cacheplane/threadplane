import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { buildOnce, type Build } from '../build-once.mjs';

let folder: string;
let runs: number;
let build: Build;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'build-once-'));
  mkdirSync(join(folder, 'src/dist'), { recursive: true });
  writeFileSync(join(folder, 'src/a.ts'), 'a');
  runs = 0;
  build = {
    inputs: [join(folder, 'src')],
    ignore: ['dist'],
    outputs: [join(folder, 'out')],
    stamp: join(folder, 'state/stamp'),
    async run() {
      runs++;
      await new Promise((next) => setTimeout(next, 20));
      mkdirSync(join(folder, 'out'), { recursive: true });
      writeFileSync(join(folder, 'out/a.js'), 'built');
    },
  };
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test('builds once for several callers at a time', async () => {
  const ran = await Promise.all([1, 2, 3].map(() => buildOnce(build)));
  expect(ran.filter(Boolean)).toHaveLength(1);
  expect(await buildOnce(build)).toBe(false);
  expect(runs).toBe(1);
});

test('builds again for a changed source and for changed or missing files', async () => {
  await buildOnce(build);
  writeFileSync(join(folder, 'src/dist/b.js'), 'not a source');
  expect(await buildOnce(build)).toBe(false);
  writeFileSync(join(folder, 'src/b.ts'), 'b');
  expect(await buildOnce(build)).toBe(true);
  writeFileSync(join(folder, 'out/a.js'), 'damaged');
  expect(await buildOnce(build)).toBe(true);
  rmSync(join(folder, 'out'), { recursive: true });
  expect(await buildOnce(build)).toBe(true);
  expect(await buildOnce(build)).toBe(false);
});

test('builds again after a failure and after a source changed during a build', async () => {
  const fails = () => {
    throw Error('no');
  };
  await expect(buildOnce({ ...build, run: fails })).rejects.toThrow('no');
  await buildOnce({
    ...build,
    async run() {
      await build.run();
      writeFileSync(join(folder, 'src/a.ts'), 'edited');
    },
  });
  expect(await buildOnce(build)).toBe(true);
  expect(await buildOnce(build)).toBe(false);
});

test('takes over from a process that is gone', async () => {
  mkdirSync(join(folder, 'state'));
  // Above the largest process id of Linux and macOS.
  writeFileSync(build.stamp + '.lock', '99999999');
  expect(await buildOnce(build)).toBe(true);
  expect(existsSync(build.stamp + '.lock')).toBe(false);
});
