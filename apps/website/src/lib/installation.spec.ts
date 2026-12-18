import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  ANGULAR_SDK_VERSION,
  REACT_INSTALL_GUIDE,
  REACT_SDK_VERSION,
} from './installation';
import { resolveWebsiteDir } from './website-dir';

it.each([
  ['angular', ANGULAR_SDK_VERSION],
  ['react', REACT_SDK_VERSION],
])('pins %s docs install commands to the version verified on npm', (framework, version) => {
  const docs = join(resolveWebsiteDir(), 'content/docs', framework);
  const files = readdirSync(docs, { recursive: true, encoding: 'utf8' });
  for (const file of files.filter(name => name.endsWith('.mdx'))) {
    const lines = readFileSync(join(docs, file), 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!/^\s*npm (?:install|i)\s/.test(line)) continue;
      // The Angular migration example still installs the pre-0.4 chat package.
      if (
        framework === 'angular' &&
        file === join('chat', 'getting-started', 'installation.mdx') &&
        line === 'npm install --save-exact @threadplane/chat@0.3.7 @threadplane/langgraph@0.3.7'
      ) continue;
      for (const [spec, name] of line.matchAll(/(@threadplane\/[\w-]+)(?:@\S+)?/g)) {
        expect(spec, `${file}: ${line}`).toBe(`${name}@${version}`);
      }
    }
  }
});

it('pins the published React packages and adapters', () => {
  expect(REACT_INSTALL_GUIDE).toContain(
    '/docs/react/chat/getting-started/installation'
  );
  expect(REACT_INSTALL_GUIDE).toContain(
    'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0'
  );
  for (const adapter of ['langgraph', 'ag-ui', 'a2ui']) {
    expect(REACT_INSTALL_GUIDE).toContain(`npm install --save-exact @threadplane/${adapter}@0.4.0`);
  }
  expect(REACT_INSTALL_GUIDE).not.toMatch(/checkout|preview|release candidate|unpublished/i);
});
