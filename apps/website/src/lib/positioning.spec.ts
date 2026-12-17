// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { GET as getLlmsText } from '../app/llms.txt/route';
import { REACT_INSTALL_GUIDE, REACT_SDK_VERSION, ANGULAR_INSTALL_GUIDE, ANGULAR_SDK_VERSION } from './installation';
import {
  CODING_AGENT_PROMPT,
  COMPONENT_SNIPPET,
  RENDER_SNIPPET,
  formatAngularRange,
  HERO_EYEBROW,
  HERO_H1,
  HERO_H1_LINES,
  HERO_PRIMARY_LABEL,
  HERO_SECONDARY_HREF,
  HERO_SECONDARY_LABEL,
  HERO_SUBHEAD,
  HERO_TRUST_LINE,
  HOME_DESCRIPTION,
  HOME_TITLE,
  INSTALL_OPTIONS,
} from './positioning';
import { WEBSITE_SUPPORTED_ANGULAR_MAJORS } from '../components/pricing/angular-support.mjs';
import { resolveWebsiteDir } from './website-dir';

const repoRoot = path.resolve(resolveWebsiteDir(), '..', '..');
const libsDir = path.join(repoRoot, 'libs');

function readPkg(dir: string): { name: string; version: string; license?: string; peerDependencies?: Record<string, string> } {
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
}

const workspacePkgs = fs
  .readdirSync(libsDir)
  .filter((d) => fs.existsSync(path.join(libsDir, d, 'package.json')))
  .map((d) => readPkg(path.join(libsDir, d)));

// The tarball ships before we move the website to a verified npm version.
// Keep the package list and flags identical across both steps.
function expectPackageCommand(pkg: string, command: string, publishedVersion: string) {
  const dir = path.join(libsDir, pkg);
  const file = path.join(dir, 'README.md');
  const releaseVersion = readPkg(dir).version;
  expect(fs.readFileSync(file, 'utf8').split(/\r?\n/), file).toContain(
    command.replaceAll(`@${publishedVersion}`, `@${releaseVersion}`)
  );
}

function parses(code: string): boolean {
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  return (sf as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length === 0;
}

describe('positioning: hero copy', () => {
  it('pairs the brand headline with a framework-neutral search title', () => {
    expect(HERO_EYEBROW).toBe('LangGraph & AG-UI');
    expect(HERO_H1).toBe('The open source (and free) threadplane for agents');
    expect(HERO_SUBHEAD).toBe(
      'Make agent work persistent, durable, visible, reviewable, and resumable.',
    );
    expect(HOME_TITLE).toBe('Threadplane — Open-Source UI for AI Agents');
    expect(HOME_DESCRIPTION).toContain('React');
    expect(HOME_DESCRIPTION).toContain('Angular');
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it('H1 lines join back to HERO_H1 on the three lines the cards are laid out for', () => {
    expect(HERO_H1_LINES).toHaveLength(3);
    expect(HERO_H1_LINES.join(' ')).toBe(HERO_H1);
    // These fixed lines use a smaller card font than the responsive homepage.
    expect(HERO_H1_LINES).toEqual([
      'The open source',
      '(and free)',
      'threadplane for agents',
    ]);
  });

  it('pins the hero action labels and the secondary destination', () => {
    expect(HERO_PRIMARY_LABEL).toBe('Install Threadplane');
    expect(HERO_SECONDARY_LABEL).toBe('See it running in the docs →');
    expect(HERO_SECONDARY_HREF).toBe('/docs/angular/chat/guides/generative-ui?mode=run');
  });

  it('trust line license word matches the Angular package manifest', () => {
    const chat = workspacePkgs.find((p) => p.name === '@threadplane/angular');
    expect(chat?.license).toBe('MIT');
    expect(HERO_TRUST_LINE).toContain(chat!.license!);
    expect(HERO_TRUST_LINE).toBe('MIT · Angular 20–22 · no account, no cloud');
  });
});

describe('positioning: install options', () => {
  it('has fake, langgraph and ag_ui variants in that order', () => {
    expect(INSTALL_OPTIONS.map((o) => o.key)).toEqual(['fake', 'langgraph', 'ag_ui']);
  });

  it('pins one tested version across Angular and each selected adapter', () => {
    const names = new Set(workspacePkgs.map((p) => p.name));
    expect(ANGULAR_SDK_VERSION).toMatch(/^\d+\.\d+\.\d+(-rc\.\d+)?$/);
    for (const opt of INSTALL_OPTIONS) {
      const pkgs = opt.command.split(' ');
      expect(pkgs.slice(0, 3)).toEqual(['npm', 'install', '--save-exact']);
      const expected = ['@threadplane/angular'];
      if (opt.key !== 'fake') expected.push(`@threadplane/${opt.key.replace('_', '-')}`);
      for (const pkg of expected) {
        expect(names.has(pkg), pkg).toBe(true);
      }
      expect(pkgs.slice(3)).toEqual(expected.map((name) => `${name}@${ANGULAR_SDK_VERSION}`));
    }
  });

  it('every peersNote starts with the same Angular range as the hero trust line', () => {
    const angularRange = formatAngularRange(WEBSITE_SUPPORTED_ANGULAR_MAJORS);
    expect(HERO_TRUST_LINE.startsWith(`MIT · ${angularRange}`)).toBe(true);
    for (const opt of INSTALL_OPTIONS) {
      expect(opt.peersNote.startsWith(angularRange), opt.key).toBe(true);
    }
  });

  it('publishes the same installation guide for developers and coding agents', async () => {
    const response = await getLlmsText();
    const summary = await response.text();
    expect(summary).toContain(ANGULAR_INSTALL_GUIDE);
    expect(summary).toContain(REACT_INSTALL_GUIDE);
    for (const file of ['README.md', 'apps/website/public/AGENTS.md', 'apps/website/public/CLAUDE.md']) {
      const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
      expect(text.includes(ANGULAR_INSTALL_GUIDE), file).toBe(true);
      expect(text.includes(REACT_INSTALL_GUIDE), file).toBe(true);
    }
  });

  it('keeps the React package README and installation pages in sync with the npm guide', () => {
    const docs = path.join(resolveWebsiteDir(), 'content/docs/react');
    const commands = REACT_INSTALL_GUIDE.split('\n').filter(line => line.startsWith('npm install'));
    expect(commands).toHaveLength(4);
    for (const command of commands) {
      expectPackageCommand('react', command, REACT_SDK_VERSION);
      const adapter = command.match(/@threadplane\/(langgraph|ag-ui)@/)?.[1];
      const files = [
        path.join(docs, 'chat/getting-started/installation.mdx'),
      ];
      if (adapter) files.push(path.join(docs, adapter, 'getting-started/installation.mdx'));
      for (const file of files) {
        expect(fs.readFileSync(file, 'utf8').split(/\r?\n/), file).toContain(command);
      }
    }
  });

  it('keeps package READMEs and quickstarts in sync with the install dialog', () => {
    const website = resolveWebsiteDir();
    for (const opt of INSTALL_OPTIONS) {
      const pkg = opt.key === 'fake' ? 'angular' : opt.key.replace('_', '-');
      expectPackageCommand(pkg, opt.command, ANGULAR_SDK_VERSION);
      for (const file of [
        path.join(website, 'content', opt.quickstartHref + '.mdx'),
        path.join(website, 'content/docs/angular/chat/getting-started/installation.mdx'),
        path.join(website, 'content/docs/angular', opt.key === 'fake'
          ? 'getting-started/quickstart.mdx'
          : `${pkg}/getting-started/installation.mdx`),
      ]) {
        const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        expect(lines.includes(opt.command), file).toBe(true);
      }
    }
  });

  it('snippets parse as TypeScript', () => {
    expect(parses(COMPONENT_SNIPPET)).toBe(true);
    expect(parses(RENDER_SNIPPET)).toBe(true);
    for (const opt of INSTALL_OPTIONS) expect(parses(opt.providerSnippet), opt.key).toBe(true);
  });

  it('pins the fake-agent quickstart href the homepage CTAs link to', () => {
    expect(INSTALL_OPTIONS[0].quickstartHref).toBe('/docs/angular/chat/getting-started/try-without-a-backend');
  });

  it('quickstart hrefs point at docs routes', () => {
    for (const opt of INSTALL_OPTIONS) expect(opt.quickstartHref).toMatch(/^\/docs\//);
  });
});

describe('positioning: coding-agent prompt', () => {
  it('references the public agent context and the fake-agent path', () => {
    expect(CODING_AGENT_PROMPT).toContain('https://threadplane.ai/AGENTS.md');
    expect(CODING_AGENT_PROMPT).toContain('provideFakeAgent()');
    expect(CODING_AGENT_PROMPT).not.toMatch(/api[_ -]?key/i);
  });
});
