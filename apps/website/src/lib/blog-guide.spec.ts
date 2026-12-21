import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getAllPosts } from './blog';

const repo = join(__dirname, '../../../..');
const GUIDE = 'apps/website/content/blog/AGENTS.md';
const guide = readFileSync(join(repo, GUIDE), 'utf8');

/**
 * The blog guide is how an agent with no history learns to write, build and
 * check a post. It is only useful while what it names still exists.
 */
describe('blog guide for agents', () => {
  it('is not mistaken for a post', () => {
    expect(existsSync(join(repo, GUIDE))).toBe(true);
    const files = getAllPosts({ includeDrafts: true }).map((post) => post.filename);
    expect(files.length).toBeGreaterThan(20);
    expect(files).not.toContain('AGENTS.md');
  });

  it('names only files that exist', () => {
    const paths = [...guide.matchAll(/`((?:apps|docs|marketing|examples|cockpit)\/[^`\s#]+)`/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(10);
    // Build output the guide tells you to delete is not expected to exist.
    for (const path of paths.filter((p) => !p.includes('/.next/'))) {
      expect(existsSync(join(repo, path)), path).toBe(true);
    }
  });

  it('covers the whole figure kit and the checks', () => {
    for (const name of [
      'Figure',
      'ChatReplay',
      'TraceTimeline',
      'BeforeAfter',
      'TrialGrid',
      'CodeResult',
      'useRadioGroup',
      'useReplay',
      'leadFigure',
      'lazy-figures.tsx',
      'measure-blog-weight.mjs',
      'spacing-grid.spec.ts',
    ]) {
      expect(guide, name).toContain(name);
    }
  });

  it('is linked from the root agent guide and the weekly content skill', () => {
    for (const file of ['AGENTS.md', 'marketing/cowork/week/SKILL.md']) {
      expect(readFileSync(join(repo, file), 'utf8'), file).toContain(GUIDE);
    }
  });
});
