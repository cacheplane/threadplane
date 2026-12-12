import { describe, expect, it } from 'vitest';
import { codeBlockTitle } from './code-block-title.js';
import { createMarkdown } from './create-markdown.js';

describe('codeBlockTitle', () => {
  for (const [meta, title] of [
    ['title="a.ts"', 'a.ts'],
    ["title='a.ts'", 'a.ts'],
    ['{1,3} title="src/app.ts" showLineNumbers', 'src/app.ts'],
    ['title="my file.ts"', 'my file.ts'],
    ['title=" padded.ts "', 'padded.ts'],
    ['title="it\'s.ts"', "it's.ts"],
    ['title="first.ts" title="second.ts"', 'first.ts'],
  ] as const)
    it(`reads ${JSON.stringify(title)} from ${JSON.stringify(meta)}`, () => {
      expect(codeBlockTitle(meta)).toBe(title);
    });

  for (const meta of [
    '',
    '{1,3}',
    'showLineNumbers',
    'title=a.ts',
    'title="a.ts',
    'title=""',
    'title="   "',
    'subtitle="a.ts"',
    'title="a.ts"x',
    'Title="a.ts"',
  ])
    it(`finds no title in ${JSON.stringify(meta)}`, () => {
      expect(codeBlockTitle(meta)).toBeUndefined();
    });

  it('ignores a value that is not a string', () => {
    expect(codeBlockTitle(undefined as unknown as string)).toBeUndefined();
  });

  it('reads the meta a parsed fence carries, and none from an indented block', () => {
    const blocks = (content: string) =>
      createMarkdown({ generation: 'a', phase: 'complete', content })
        .getSnapshot()
        .root!.children.filter((node) => node.type === 'code-block');
    const [fenced] = blocks('```ts title="a.ts"\nconst a = 1;\n```\n');
    expect(fenced?.type === 'code-block' && codeBlockTitle(fenced.meta)).toBe('a.ts');
    const [indented] = blocks('Text\n\n    title="a.ts"\n');
    expect(indented?.type === 'code-block' && codeBlockTitle(indented.meta)).toBeUndefined();
  });
});
