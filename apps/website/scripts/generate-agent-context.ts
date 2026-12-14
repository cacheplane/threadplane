import { AGENT_INTRODUCTION } from '../src/lib/agent-introduction';
import fs from 'fs';
import path from 'path';

import {
  ANGULAR_INSTALL_GUIDE,
  ANGULAR_SDK_VERSION as version,
} from '../src/lib/installation';

const CONTENT_DIR = path.join(__dirname, '..', 'content');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function generate(templateFile: string, outFile: string): void {
  const templatePath = path.join(CONTENT_DIR, templateFile);
  if (!fs.existsSync(templatePath)) {
    console.error(`Template not found: ${templatePath}`);
    process.exit(1);
  }
  const template = fs.readFileSync(templatePath, 'utf8');
  const output = template
    .replaceAll('@VERSION@', version)
    .replace('@AGENT_INTRODUCTION@', AGENT_INTRODUCTION)
    .replace('@ANGULAR_INSTALL@', ANGULAR_INSTALL_GUIDE);
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, outFile), output);
  console.log(`✓ ${outFile} (v${version})`);
}

generate('CLAUDE.md.template', 'CLAUDE.md');
generate('AGENTS.md.template', 'AGENTS.md');

// Keep the GitHub quickstart in sync without rewriting contributor-authored prose.
const readmePath = path.join(__dirname, '../../../README.md');
const readme = fs.readFileSync(readmePath, 'utf8');
const section = /<!-- angular-install:start -->[\s\S]*?<!-- angular-install:end -->/;
if (!section.test(readme)) throw new Error('Missing angular-install markers in README.md');
fs.writeFileSync(readmePath, readme.replace(
  section,
  `<!-- angular-install:start -->\n${ANGULAR_INSTALL_GUIDE}\n<!-- angular-install:end -->`,
));
