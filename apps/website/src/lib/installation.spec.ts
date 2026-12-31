import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  ANGULAR_INSTALL_GUIDE,
  ANGULAR_SDK_VERSION,
  INSTALL_COMMANDS,
  REACT_CANDIDATE_COMMANDS,
  REACT_INSTALL_GUIDE,
  REACT_SDK_VERSION,
  UI_CANDIDATE_COMMANDS,
  UI_CANDIDATE_VERSION,
} from './installation';
import { resolveWebsiteDir } from './website-dir';

const a2uiQuickstart = join('a2ui', 'getting-started', 'quickstart.mdx');
const quickstart = join('getting-started', 'quickstart.mdx');
function answerChatInstall(framework: 'angular' | 'react') {
  return `${UI_CANDIDATE_COMMANDS[framework]['answer-ui']} @threadplane/ag-ui@${UI_CANDIDATE_VERSION}`;
}
const answerUiGuide = join('render', 'guides', 'answer-ui.mdx');
const answerUiQuickstart = join('answer-ui', quickstart);

it('pins Answer UI and A2UI to the verified release candidate', () => {
  expect(UI_CANDIDATE_VERSION).toBe('0.5.0-rc.6');
});

it.each(['angular', 'react'] as const)('matches the %s UI guides to the candidate install commands', framework => {
  const docs = join(resolveWebsiteDir(), 'content/docs', framework);
  const lines = (file: string) => readFileSync(join(docs, file), 'utf8').split(/\r?\n/);
  expect(lines(a2uiQuickstart)).toContain(UI_CANDIDATE_COMMANDS[framework].a2ui);
  expect(lines(quickstart)).toContain(answerChatInstall(framework));
  const answerUi = lines(answerUiGuide);
  expect(lines(answerUiQuickstart)).toContain(UI_CANDIDATE_COMMANDS[framework]['answer-ui']);
  expect(answerUi).toContain(UI_CANDIDATE_COMMANDS[framework]['answer-ui']);
  expect(answerUi).toContain(`npm install --save-exact @threadplane/answer-ui@${UI_CANDIDATE_VERSION}`);
});

it.each(['angular', 'react'])('keeps the %s Strands adapter aligned with the A2UI candidate', framework => {
  const docs = join(resolveWebsiteDir(), 'content/docs', framework);
  const strands = join(docs, 'runtimes/aws-strands/quickstart.mdx');
  expect(readFileSync(strands, 'utf8')).toContain(`@threadplane/ag-ui@${UI_CANDIDATE_VERSION}`);
  expect(readFileSync(join(docs, a2uiQuickstart), 'utf8')).toContain('/integrations/strands-agents#guest-form');
});

it.each([
  ['angular', ANGULAR_SDK_VERSION],
  ['react', REACT_SDK_VERSION],
] as const)('pins %s docs install commands to the version verified on npm', (framework, version) => {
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
        const candidate = file === a2uiQuickstart || file === answerUiGuide || file.startsWith(join('answer-ui', 'getting-started')) ||
          (file === quickstart && line === answerChatInstall(framework));
        const expected = candidate ? UI_CANDIDATE_VERSION : version;
        expect(spec, `${file}: ${line}`).toBe(`${name}@${expected}`);
      }
    }
  }
});

it('shows the stable Angular commands in the dialog and generated guides', () => {
  const angular = 'npm install --save-exact @threadplane/angular@0.4.0';
  expect(INSTALL_COMMANDS).toEqual({
    fake: angular,
    langgraph: `${angular} @threadplane/langgraph@0.4.0`,
    ag_ui: `${angular} @threadplane/ag-ui@0.4.0`,
  });
  for (const command of Object.values(INSTALL_COMMANDS)) {
    expect(ANGULAR_INSTALL_GUIDE.split('\n')).toContain(command);
  }
  expect(ANGULAR_INSTALL_GUIDE).not.toMatch(/release candidate|-rc\./i);
});

it('keeps the Angular prompt in llms-full.txt in sync with the LangGraph install command', () => {
  const prompt = readFileSync(
    join(resolveWebsiteDir(), 'content/prompts/getting-started.md'),
    'utf8'
  );
  expect(prompt.split(/\r?\n/)).toContain(INSTALL_COMMANDS.langgraph);
  expect(prompt).not.toMatch(/release candidate|-rc\./i);
});

it('uses the verified 0.4.0 commands in the React guide', () => {
  expect(REACT_INSTALL_GUIDE).toContain(
    '/docs/react/chat/getting-started/installation'
  );
  for (const command of Object.values(REACT_CANDIDATE_COMMANDS)) {
    expect(REACT_INSTALL_GUIDE.split('\n')).toContain(command);
  }
  expect(REACT_INSTALL_GUIDE).not.toMatch(/checkout|preview|release candidate|unpublished/i);
  expect(REACT_CANDIDATE_COMMANDS).toEqual({
    fake: 'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0',
    langgraph: 'npm install --save-exact @threadplane/langgraph@0.4.0',
    ag_ui: 'npm install --save-exact @threadplane/ag-ui@0.4.0',
    a2ui: 'npm install --save-exact @threadplane/a2ui@0.4.0',
  });
});
