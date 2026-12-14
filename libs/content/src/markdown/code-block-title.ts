// A `title` attribute in a fenced code block's info string, after the language:
// ```ts title="src/app.ts"  or  ```ts {1,3} title='app.ts' showLineNumbers
const titleAttribute = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')(?=\s|$)/;

/**
 * The title a fenced code block's info string names, such as `src/app.ts` for
 * ```` ```ts title="src/app.ts" ````. Pass the code-block node's `meta`. Only a quoted `title`
 * attribute counts; any other meta, such as line ranges or flags, gives `undefined`, as does a
 * blank title.
 */
export function codeBlockTitle(meta: string): string | undefined {
  if (typeof meta !== 'string') return undefined;
  const match = titleAttribute.exec(meta);
  const title = (match?.[1] ?? match?.[2])?.trim();
  return title || undefined;
}
