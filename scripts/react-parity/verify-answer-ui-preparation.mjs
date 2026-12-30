import { deepStrictEqual, equal } from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tsImport } from 'tsx/esm/api';

const root = resolve(import.meta.dirname, '../..');
const { createAnswerUi } = await tsImport('../../libs/middleware/src/answer-ui/index.ts', import.meta.url);
const input = readFileSync(resolve(root, 'fixtures/generative-ui/answer-ui-selection.json'), 'utf8');
const fixture = JSON.parse(input);
equal(fixture.version, 1);
equal(new Set(fixture.cases.map(c => c.name)).size, fixture.cases.length);
const ui = createAnswerUi(fixture.options);
const py = JSON.parse(execFileSync('uv', [
  'run', '--locked', '--no-editable', '--reinstall-package', 'threadplane-middleware',
  'python', 'tests/replay_answer_ui.py',
], { cwd: resolve(root, 'packages/threadplane-middleware'), input, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
equal(py.length, fixture.cases.length);
for (const [index, vector] of fixture.cases.entries()) {
  const result = ui.prepare({ context: fixture.context, ...vector.input });
  const { name, source, capabilities, rejections } = vector;
  const { diagnostics, instructions } = result;
  const expected = {
    catalogVersion: 1, digest: diagnostics.digest, source, capabilities, rejections,
    instructionBytes: Buffer.byteLength(instructions), selectionCalls: 0,
  };
  deepStrictEqual(diagnostics, expected, name);
  const other = py[index];
  equal(other.name, name);
  deepStrictEqual(other.diagnostics, expected, name);
  deepStrictEqual(other.capabilities, capabilities, name);
  deepStrictEqual(other.intent, result.intent ?? null, name);
  if (other.instructions !== instructions) throw Error('Answer UI instruction drift in ' + name);
}
if (!py.length) throw Error('Missing Answer UI preparation vectors');
console.log('Answer UI preparation parity passed for', py.length, 'vectors. Catalog', py[0].diagnostics.digest);
