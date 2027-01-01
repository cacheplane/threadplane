import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeAgentCatalog } from '../package/write-agent-catalog.mts';
import { expect, test } from 'vitest';
import { agentCatalog, validateAgentCatalog } from '../server/agent-catalog';
import { capabilityCatalog } from '../eval/legacy/index';
import { compileMessage } from './compiler-api';

test('the technical fragments keep the reviewed historical prompts intact', () => {
  expect(createHash('sha256').update(JSON.stringify(capabilityCatalog)).digest('hex')).toBe(
    '006fb935d6ce43baf635f0bec154b42526dbc207b6e918d3adc7501aa36a2356'
  );
  const { core, controls } = agentCatalog;
  const prompt = [core, controls.format + ' ' + controls.limits].join('\n\n');
  expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(8258);
  expect(agentCatalog.groups.map(g => Buffer.byteLength(g.text))).toEqual(
    [169, 211, 1945, 483, 658, 1046, 87, 1079, 1921]
  );
  const geometry = agentCatalog.groups.find(g => g.id === 'geometry');
  if (!geometry) throw Error('Missing geometry group');
  expect(geometry.text).toContain('slice:');
  expect(geometry.text).not.toContain('lineage:');
  expect(compileMessage(agentCatalog.core)).toHaveLength(1);
  validateAgentCatalog(agentCatalog);
});

test('the versioned catalog rejects unknown metadata and changed fragments', () => {
  const first = agentCatalog.groups[0];
  for (const delta of [
    { version: 2 }, { compiler: 'unsupported' }, { fence: 'unknown' },
    { pattern: '.*' }, { subjects: { space: ['geometry'] } }, { topics: {} },
    { groups: [...agentCatalog.groups, first] },
    ...[{ pattern: '.*' }, { text: 'Return only a block' }, { text: 'broken: {}' }]
      .map(fields => ({ groups: [{ ...first, ...fields }, ...agentCatalog.groups.slice(1)] })),
  ]) expect(() => validateAgentCatalog({ ...agentCatalog, ...delta })).toThrow();
});

test('generation is deterministic and checks never rewrite drift', async () => {
  const root = await mkdtemp(join(tmpdir(), 'answer-ui-catalog-'));
  try {
    const digest = await writeAgentCatalog(root, false);
    expect(await writeAgentCatalog(root, false)).toBe(digest);
    expect(await writeAgentCatalog(root, true)).toBe(digest);
    const path = join(root, 'libs/middleware/src/answer-ui/catalog.generated.ts');
    await writeFile(path, 'stale');
    await expect(writeAgentCatalog(root, true)).rejects.toThrow('Stale Answer UI catalog');
    expect(await readFile(path, 'utf8')).toBe('stale');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
