import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

/**
 * Test-only: read the repository as it was at a release tag, so a release
 * post's figures can be checked against what that release shipped.
 *
 * CI's website job checks out the full history with its tags, so these
 * checks always run there; see `checksTag`.
 */
export const repo = join(__dirname, '../../../../../../..');

export function hasTag(tag: string): boolean {
  try {
    execFileSync(
      'git',
      ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`],
      { cwd: repo, stdio: 'ignore' }
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a spec should run its checks against `tag`. In CI they always run,
 * so a checkout without tags fails instead of quietly skipping the checks
 * that tie a post to its release. Locally they skip until `git fetch --tags`.
 */
export function checksTag(tag: string): boolean {
  return Boolean(process.env.CI) || hasTag(tag);
}

export function git(...args: string[]): string {
  return execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

/** A file's text at a tag. */
export const atTag = (tag: string, path: string) =>
  git('show', `${tag}:${path}`);

/** A file's text today. */
export const today = (path: string) => readFileSync(join(repo, path), 'utf8');

/**
 * Compile a module and its relative imports as they were at a tag, and load
 * it. Used to run a release's own code on a figure's cases.
 */
export function loadAtTag<T>(
  tag: string,
  dir: string,
  entry: string,
  siblings: readonly string[]
): T {
  const out = mkdtempSync(join(tmpdir(), 'blog-tag-'));
  try {
    for (const name of [entry, ...siblings]) {
      const { outputText } = ts.transpileModule(
        atTag(tag, `${dir}/${name}.ts`),
        {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
          },
        }
      );
      writeFileSync(join(out, `${name}.js`), outputText);
    }
    return createRequire(join(out, 'index.js'))(`./${entry}.js`) as T;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** Site links in a post (`](/docs/...)`, `](/blog/...)`) whose page does not exist. */
export function missingPages(post: string): string[] {
  const posts = readdirSync(join(repo, 'apps/website/content/blog'));
  return [...post.matchAll(/\]\((\/(?:docs|blog)\/[^)#?\s]+)/g)]
    .map(([, href]) => href)
    .filter((href) => {
      if (href.startsWith('/blog/'))
        return !posts.some((file) => file.endsWith(`-${href.slice(6)}.mdx`));
      const page = join(repo, 'apps/website/content', href);
      return !existsSync(`${page}.mdx`) && !existsSync(join(page, 'index.mdx'));
    });
}

/** The one item a test expects to find, or a failure naming what was missing. */
export function only<T>(
  items: readonly T[],
  match: (item: T) => boolean,
  what: string
): T {
  const found = items.find(match);
  if (found === undefined) throw new Error(`No ${what}`);
  return found;
}
