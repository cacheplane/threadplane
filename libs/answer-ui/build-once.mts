import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

export interface Build {
  /** Files and folders the result depends on. */
  readonly inputs: readonly string[];
  /** Files and folders the build writes. */
  readonly outputs: readonly string[];
  /** Names of files and folders in `inputs` to leave out. */
  readonly ignore?: readonly string[];
  /** Remembers what the last build read and wrote. */
  readonly stamp: string;
  readonly run: () => unknown;
}

function digest(paths: readonly string[], ignore: readonly string[] = []) {
  const hash = createHash('sha256');
  const add = (path: string) => {
    if (!existsSync(path)) return void hash.update(path + '\0missing\0');
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort())
        if (!ignore.includes(name)) add(join(path, name));
      return;
    }
    hash
      .update(path + '\0')
      .update(readFileSync(path))
      .update('\0');
  };
  paths.forEach(add);
  return hash.digest('hex');
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/**
 * Run a build unless its files are already there, one process at a time.
 * Returns whether it ran.
 */
export async function buildOnce(build: Build): Promise<boolean> {
  const { inputs, outputs, ignore, stamp, run } = build;
  const state = () => digest(inputs, ignore) + ' ' + digest(outputs);
  const done = () =>
    existsSync(stamp) && readFileSync(stamp, 'utf8') === state();
  if (done()) return false;
  const lock = stamp + '.lock';
  mkdirSync(dirname(lock), { recursive: true });
  for (;;)
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      // Empty while its owner is still writing it.
      const owner = Number(
        existsSync(lock) ? readFileSync(lock, 'utf8') : process.pid
      );
      if (owner && !alive(owner)) rmSync(lock, { force: true });
      else await new Promise((next) => setTimeout(next, 100));
    }
  try {
    if (done()) return false;
    rmSync(stamp, { force: true });
    const before = digest(inputs, ignore);
    await run();
    // A source that changed meanwhile leaves no stamp, so the next one builds.
    if (digest(inputs, ignore) === before) writeFileSync(stamp, state());
    return true;
  } finally {
    rmSync(lock, { force: true });
  }
}
