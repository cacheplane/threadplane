import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const read = (name: string) =>
  readFileSync(new URL(name, import.meta.url), 'utf8');
it('keeps long skill files readable inside the shared inspector', () => {
  const css = read('./styles.css');
  expect(css).toMatch(/\.skill-panels\s*\{[^}]*flex-direction:\s*column/);
  expect(css).toMatch(
    /\.skill-panels pre[^{]*\{[^}]*white-space:\s*pre-wrap[^}]*overflow-wrap:\s*anywhere/
  );
});
it('mounts only after runtime configuration, marks readiness, and releases on pagehide', () => {
  const source = read('./main.tsx');
  expect(source).toContain('awaitConfiguration()');
  expect(source.indexOf('awaitConfiguration()')).toBeLessThan(
    source.indexOf('root.render(')
  );
  expect(source).toContain('bridge.markReady()');
  expect(source).toContain("'pagehide'");
  expect(source).toContain('root.unmount()');
  expect(source).toContain('bridge.dispose()');
  expect(source).toContain('GENERATED_RUNTIME_PARENT_ORIGINS');
});
it('uses native React surfaces and keeps ownership inside the Skills app', () => {
  const source = read('./app.tsx');
  for (const name of [
    'useAgent',
    'MessageList',
    'Markdown',
    'ChatInput',
    'ToolObservation',
  ])
    expect(source).toContain(name);
  expect(source).not.toMatch(
    /subagents|deep_agents\.skills|dangerouslySetInnerHTML/
  );
  expect(read('./styles.css')).toContain('overflow-wrap: anywhere');
});
