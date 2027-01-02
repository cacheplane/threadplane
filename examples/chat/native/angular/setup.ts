import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

// Angular's bundler walks ancestor directories of the disposable consumers.
// A macOS per-user temp directory can contain hundreds of thousands of entries.
export default function setup() {
  if (process.platform !== 'darwin' || !/^\/(?:private\/)?var\/folders\//.test(tmpdir())) return;

  const original = process.env.TMPDIR;
  const scratch = mkdtempSync('/private/tmp/native-angular-');
  process.env.TMPDIR = scratch;
  return () => {
    if (original === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = original;
    rmSync(scratch, { recursive: true, force: true });
  };
}
