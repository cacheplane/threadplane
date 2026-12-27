import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveWebsiteDir } from './website-dir';

/**
 * Review defects found in the generative UI pages. Each one rendered fine and
 * read wrong, and nothing else in the suite compiles an Angular template or
 * reads prose, so each is pinned here by the rule it broke.
 */
const WEBSITE_ROOT = resolveWebsiteDir();
const DOCS_ROOT = join(WEBSITE_ROOT, 'content', 'docs');
const DESIGN_ROOT = join(WEBSITE_ROOT, '..', '..', 'libs', 'answer-ui', 'design');

const PAGES = [
  'angular/chat/guides/generative-ui.mdx',
  'react/chat/guides/generative-ui.mdx',
  'angular/render/guides/answer-ui.mdx',
  'react/render/guides/answer-ui.mdx',
] as const;
const ANGULAR_PAGES = PAGES.filter((page) => page.startsWith('angular/'));
const ANSWER_UI_PAGES = PAGES.filter((page) => page.endsWith('answer-ui.mdx'));

function page(relativePath: string): string {
  return readFileSync(join(DOCS_ROOT, relativePath), 'utf8');
}

interface Fence {
  readonly language: string;
  readonly code: string;
  readonly line: number;
}

/** Fenced blocks, with either fence mark, at the top level of a page. */
function fences(content: string): Fence[] {
  const found: Fence[] = [];
  const lines = content.split('\n');
  let open: { mark: string; language: string; line: number; body: string[] } | undefined;
  lines.forEach((line, index) => {
    if (open) {
      if (line.trim() === open.mark) {
        found.push({ language: open.language, code: open.body.join('\n'), line: open.line });
        open = undefined;
      } else {
        open.body.push(line);
      }
      return;
    }
    const start = /^(`{3,}|~{3,})(\S*)/.exec(line);
    if (start) open = { mark: start[1], language: start[2], line: index + 1, body: [] };
  });
  return found;
}

/** Names a snippet introduces: members, variables, parameters and imports. */
function declared(code: string): Set<string> {
  const names = new Set<string>();
  const patterns = [
    /\b(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g,
    /\b(?:private|protected|public|readonly|static)\s+(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*(?:[=:(]|<)/g,
    /^\s{2}([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{/gm,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) names.add(match[1]);
  }
  for (const match of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const name of match[1].split(',')) {
      const local = name.trim().split(/\s+as\s+/).pop();
      if (local) names.add(local.replace(/^type\s+/, ''));
    }
  }
  return names;
}

/** The first identifier of each expression an inline template binds. */
function templateRoots(code: string): string[] {
  const template = /template:\s*`([\s\S]*?)`/.exec(code)?.[1];
  if (!template) return [];
  const expressions = [
    ...[...template.matchAll(/[[(][\w.-]+[\])]="([^"]*)"/g)].map((match) => match[1]),
    ...[...template.matchAll(/\{\{([^}]*)\}\}/g)].map((match) => match[1]),
  ];
  return expressions
    .map((expression) => /^\s*!?\s*([A-Za-z_$][\w$]*)/.exec(expression)?.[1])
    .filter((name): name is string => !!name && name !== '$event');
}

describe('generative UI pages', () => {
  it.each(PAGES)('%s answers Yes or No only under a question heading', (path) => {
    const lines = page(path).split('\n');
    const offenders: string[] = [];
    lines.forEach((line, index) => {
      if (!/^(No|Yes)\.$/.test(line.trim())) return;
      let above = index - 1;
      while (above >= 0 && lines[above].trim() === '') above -= 1;
      const heading = lines[above] ?? '';
      if (/^#{1,6}\s/.test(heading) && !heading.trim().endsWith('?')) {
        offenders.push(`${path}:${index + 1} "${line.trim()}" under "${heading.trim()}"`);
      }
    });
    expect(offenders).toEqual([]);
  });

  it.each(ANGULAR_PAGES)('%s declares what its TypeScript snippets use', (path) => {
    const offenders: string[] = [];
    for (const fence of fences(page(path))) {
      if (!/^(ts|typescript)$/.test(fence.language)) continue;
      const names = declared(fence.code);
      const used = new Set<string>();
      for (const match of fence.code.matchAll(/\bthis\.([A-Za-z_$][\w$]*)/g)) used.add(match[1]);
      if (fence.code.includes('@Component')) {
        for (const name of templateRoots(fence.code)) used.add(name);
      }
      // The authorization predicate is the line readers copy first.
      for (const match of fence.code.matchAll(/accepts:\s*\(message\)\s*=>\s*([A-Za-z_$][\w$]*)/g)) {
        if (match[1] !== 'this' && match[1] !== 'message') used.add(match[1]);
      }
      for (const name of used) {
        if (!names.has(name)) offenders.push(`${path}:${fence.line} uses "${name}" without declaring it`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each(ANSWER_UI_PAGES)('%s says when server validation rejects a message', (path) => {
    const content = page(path);
    const sentence = content.split('\n').find((line) => line.includes('rejects the whole message'));
    expect(sentence, 'the validation sentence').toBeDefined();
    // A valid answer is accepted. The sentence has to carry its condition.
    expect(sentence).toMatch(/\b(when|if)\b[^.]*\b(invalid|fails|breaks|over a limit|policy)\b/i);
  });

  it.each(ANSWER_UI_PAGES)('%s lists every field of the range control, and its override shows the words of the answer', (path) => {
    const source = readFileSync(join(DESIGN_ROOT, '..', 'src', 'view', 'range.ts'), 'utf8');
    const control = /export interface RangeControl \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
    const fields = [...control.matchAll(/readonly (\w+)\??:/g)].map((match) => match[1]);
    expect(fields).toContain('display');
    const sentence = page(path).split('\n').find((line) => line.includes('and nothing else.'));
    for (const field of fields) expect(sentence, field).toContain(`\`${field}\``);
    const override = fences(page(path)).find((fence) => fence.code.includes('components: { range:'));
    expect(override?.code).toMatch(/<output>\{+ ?(control\(\)\.)?display \?\? (control\(\)\.)?value ?\}+<\/output>/);
  });

  it.each(ANSWER_UI_PAGES)('%s names what comes from the compiler entry', (path) => {
    const content = page(path);
    const sentence = content.split('\n').find((line) => line.includes('`/compiler` entry'));
    expect(sentence, 'the compiler entry sentence').toBeDefined();
    expect(sentence).not.toMatch(/^Both\b/);
    expect(sentence).toContain('`messageInstructions`');
    expect(sentence).toContain('`compileMessage`');
  });

  it.each(ANSWER_UI_PAGES)('%s spells neighbor one way', (path) => {
    expect(page(path)).not.toMatch(/neighbour/i);
  });
});

describe('Answer UI architecture review', () => {
  const review = readFileSync(join(DESIGN_ROOT, 'generative-ui.md'), 'utf8');
  const headings = review
    .split('\n')
    .filter((line) => /^#{1,6}\s/.test(line))
    .map((line) => line.replace(/^#+\s+/, '').trim());

  it('names its historical sections by their real headings', () => {
    const status = review.split('\n').find((line) => line.startsWith('The sections '));
    expect(status, 'the status paragraph').toBeDefined();
    const named = [...(status ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) expect(headings).toContain(name);
  });

  it('does not key a part owner on the delivery generation', () => {
    const start = review.indexOf('## Recommended common layer');
    const end = review.indexOf('### Developer experience');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const layer = review.slice(start, end);
    // Spec 5.2: the owner key is (session, message ID, index, epoch).
    expect(layer).not.toMatch(/Scope by[^.]*generation/i);
    expect(layer).toMatch(/Scope by session, message ID, block index and epoch/);
  });
});
