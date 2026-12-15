import { AGENT_INTRODUCTION } from '../src/lib/agent-introduction';
import fs from 'fs';
import path from 'path';

import {
  ANGULAR_INSTALL_GUIDE,
  REACT_INSTALL_GUIDE,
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
    .replace('@REACT_INSTALL@', REACT_INSTALL_GUIDE)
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
let updated = readme;
for (const [framework, guide] of [
  ['angular', ANGULAR_INSTALL_GUIDE],
  ['react', REACT_INSTALL_GUIDE],
]) {
  const start = `<!-- ${framework}-install:start -->`;
  const end = `<!-- ${framework}-install:end -->`;
  const section = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!section.test(updated))
    throw new Error(`Missing ${framework}-install markers in README.md`);
  updated = updated.replace(section, `${start}\n${guide}\n${end}`);
}
fs.writeFileSync(readmePath, updated);
