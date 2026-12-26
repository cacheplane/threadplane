// The code of a guest and the style sheet are text in the source, where the
// bundler takes them as they are. This makes them smaller for the package.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build, transform, type Plugin } from 'esbuild';
import ts from 'typescript';

const source = resolve(import.meta.dirname, '../src');

/** What a module of the source exports, evaluated here. */
async function evaluated(file: string): Promise<Record<string, unknown>> {
  const { outputFiles } = await build({
    entryPoints: [resolve(source, file)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'es2022',
    write: false,
    logLevel: 'error',
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('module', 'exports', 'require', outputFiles[0].text)(
    module,
    module.exports,
    createRequire(import.meta.url)
  );
  return module.exports;
}

/**
 * One expression with shorter names and no comments. The syntax stays as it is
 * written: a guest's limit counts its branches and calls, so an answer must
 * not take more of them here than it does in the specs.
 */
async function expression(text: string): Promise<string> {
  const { code } = await transform('guest=' + text, {
    minifyWhitespace: true,
    minifyIdentifiers: true,
    target: 'esnext',
    charset: 'utf8',
    legalComments: 'none',
  });
  const [, body] = /^guest=([^]*);\n$/.exec(code) ?? [];
  if (!body) throw Error('A text of the guest is not one expression');
  return body;
}

type Texts = { [name: string]: string | Texts };
async function minified(texts: Texts): Promise<Texts> {
  const entries = Object.entries(texts).map(async ([name, text]) => [
    name,
    typeof text === 'string' ? await expression(text) : await minified(text),
  ]);
  return Object.fromEntries(await Promise.all(entries));
}

const written = async () =>
  (await evaluated('guest-text.ts'))['guest'] as Texts;
let made: Promise<Texts> | undefined;
/** `guest` of `src/guest-text.ts`, as the package has it. */
export const guestText = () => (made ??= written().then(minified));

/** Bundle the smaller text in place of the source's. */
export const smallGuest: Plugin = {
  name: 'small-guest',
  setup(ctx) {
    ctx.onLoad({ filter: /[\\/]src[\\/]guest-text\.ts$/ }, async () => ({
      contents: `export const guest = ${JSON.stringify(await guestText())}`,
    }));
  },
};

/**
 * Long pieces of the guest's text, as the source and as the package have it.
 * A file that a page loads for itself holds none of them. They have no sign
 * that a bundler writes in another way, and those of the source are nowhere
 * in the text of the package.
 */
export async function guestTraces() {
  const all = (texts: Texts) =>
    ['work', 'atoms', 'parts'].flatMap((name) => {
      const text = texts[name];
      return typeof text === 'string'
        ? [text]
        : (Object.values(text) as string[]);
    });
  const pieces = (texts: Texts, piece: RegExp): string[] =>
    all(texts).flatMap((text) => text.match(piece) ?? []);
  const small = await guestText();
  return {
    source: pieces(
      await written(),
      /(?<=\n *)[^\s/][^\\`\n]{60,}(?=\n)/g
    ).filter((line) => !all(small).some((text) => text.includes(line))),
    packed: pieces(small, /[\w$=>(){}[\];,.?:!+*<&|-]{40,}/g),
  };
}

/**
 * `answerUiStyles` as the package has it: the same rules, without comments and
 * without space that means nothing. No rule is merged, and no value is written
 * in another way that an older browser may not know.
 */
export async function styleText(): Promise<string> {
  const { answerUiStyles } = await evaluated('view/styles.ts');
  const { code, warnings } = await transform(String(answerUiStyles), {
    loader: 'css',
    minifyWhitespace: true,
    target: 'esnext',
    // An app may serve it as a file, whose encoding is not ours to choose.
    charset: 'ascii',
  });
  if (warnings.length) throw Error('Style sheet: ' + warnings[0].text);
  return code.trim();
}

/** Put the style sheet into its module as one text, in place of all that makes it. */
export const smallStyles: Plugin = {
  name: 'small-styles',
  setup(ctx) {
    ctx.onLoad(
      { filter: /[\\/]src[\\/]view[\\/]styles\.ts$/ },
      async ({ path }) => {
        const file = ts.createSourceFile(
          path,
          await readFile(path, 'utf8'),
          ts.ScriptTarget.ESNext,
          true
        );
        const isFunction = (node: ts.Node) => ts.isFunctionDeclaration(node);
        const functions = file.statements
          .filter(isFunction)
          .map((node) => node.getText());
        // They may use the sheet, and nothing else that the module has.
        const gone = file.statements
          .filter((node) => !isFunction(node))
          .flatMap((node) => node.getText().match(/(?<=^(?:export )?const )\w+/) ?? [])
          .concat(ts.preProcessFile(file.text).importedFiles.map((name) => name.fileName))
          .filter((name) => name !== 'answerUiStyles');
        if (gone.some((name) => functions.join().includes(name)))
          throw Error('A function beside the style sheet uses what makes it');
        return {
          loader: 'ts',
          contents: [
            `export const answerUiStyles = ${JSON.stringify(await styleText())};`,
            ...functions,
          ].join('\n'),
        };
      }
    );
  },
};
