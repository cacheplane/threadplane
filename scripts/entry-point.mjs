import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Whether the module at `moduleUrl` is the script Node was started with, as
 * opposed to a module something else imported.
 *
 * Call it as `isEntryPoint(import.meta.url)`. Both sides are compared as real
 * paths: Node resolves symlinks in `import.meta.url` but leaves `process.argv[1]`
 * as it was typed, so comparing the two directly reports "imported" whenever the
 * script is started by a path that crosses a symlink (a symlinked checkout, or
 * /tmp on macOS). A script guarded that way then exits 0 having done nothing.
 *
 * @param {string} moduleUrl The calling module's `import.meta.url`.
 * @param {string | undefined} [entryPath] The path Node was started with.
 * @returns {boolean}
 */
export function isEntryPoint(moduleUrl, entryPath = process.argv[1]) {
  // No script at all: `node -e`, `node --input-type=module`, the REPL.
  if (!entryPath) return false;
  let entry;
  try {
    entry = realpathSync(entryPath);
  } catch (error) {
    // A path that names no file cannot be the module that is running.
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return false;
    throw error;
  }
  return entry === realpathSync(fileURLToPath(moduleUrl));
}
