import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const repo = resolve(__dirname, '../../..');
const docs = join(repo, 'apps/website/content/docs/react');

it('compiles each React guide example independently against the public APIs', () => {
  const directory = mkdtempSync(join(repo, '.threadplane-react-doc-examples-'));
  try {
    const files = [join(repo, 'node_modules/vite/client.d.ts')];
    for (const page of readdirSync(docs, {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (!page.endsWith('.mdx')) continue;
      const source = readFileSync(join(docs, page), 'utf8');
      const fences = /^(`{3}|~{3})(tsx?|typescript)\s*\n([\s\S]*?)^\1$/gm;
      for (const match of source.matchAll(fences)) {
        const line = source.slice(0, match.index).split('\n').length + 1;
        const ext = match[2] === 'tsx' ? 'tsx' : 'ts';
        const file = join(
          directory,
          `${page.replaceAll(sep, '-')}-L${line}.${ext}`
        );
        writeFileSync(file, match[3]);
        files.push(file);
      }
    }
    expect(
      files.some(
        (file) =>
          basename(file).startsWith('getting-started-quickstart.mdx-L') &&
          file.endsWith('.tsx')
      )
    ).toBe(true);
    const configPath = join(
      repo,
      'apps/website/scripts/whitepapers/tsconfig.react.json'
    );
    const parsed = ts.getParsedCommandLineOfConfigFile(
      configPath,
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
          throw new Error(
            ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
          );
        },
      }
    );
    expect(parsed).toBeDefined();
    if (!parsed)
      throw new Error(
        'Unable to load the React example compiler configuration'
      );
    const options = {
      ...parsed.options,
      typeRoots: [join(repo, 'node_modules/@types')],
      paths: {
        ...parsed.options.paths,
        '@threadplane/react/debug': [
          join(repo, 'libs/react/src/debug/index.ts'),
        ],
      },
    };
    const program = ts.createProgram(files, options);
    const diagnostics = [
      ...parsed.errors,
      ...ts.getPreEmitDiagnostics(program),
    ];
    expect(
      ts.formatDiagnostics(diagnostics, {
        getCurrentDirectory: () => repo,
        getCanonicalFileName: (file) => file,
        getNewLine: () => '\n',
      })
    ).toBe('');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 90_000);
