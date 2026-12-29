import {
  mkdirSync,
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
const quickstart = join('getting-started', 'quickstart.mdx');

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
      const fences = /^(`{3}|~{3})(tsx?|typescript)\b([^\r\n]*)\r?\n([\s\S]*?)^\1\s*$/gm;
      const app = new Map<string, string>();
      for (const match of source.matchAll(fences)) {
        const line = source.slice(0, match.index).split('\n').length + 1;
        const stem = join(directory, `${page.replaceAll(sep, '-')}-L${line}`);
        const title = match[3].match(/\btitle="([^"]+)"/)?.[1];
        if (page === quickstart && title) {
          // The last two sections show excerpts of downloadable apps.
          if (title === 'src/App.tsx · excerpt') continue;
          expect(title).toMatch(/^src\/[\w-]+\.tsx?$/);
          const name = basename(title);
          app.set(name, match[4]);
          // Keep the current app with each replacement session. Separate
          // directories let relative imports resolve to that step's files.
          if (!app.has('App.tsx') || !['App.tsx', 'session.ts'].includes(name))
            continue;
          mkdirSync(stem);
          for (const [filename, code] of app) {
            const file = join(stem, filename);
            writeFileSync(file, code);
            files.push(file);
          }
          continue;
        }
        const ext = match[2] === 'tsx' ? 'tsx' : 'ts';
        const file = `${stem}.${ext}`;
        writeFileSync(file, match[4]);
        files.push(file);
      }
    }
    // Starter, three adapter tabs, client tool, then the tool card.
    expect(files.filter((file) => basename(file) === 'App.tsx')).toHaveLength(6);
    for (const name of ['react-a2ui.tsx', 'react-json-render.tsx']) {
      files.push(join(repo, 'apps/website/public/quickstart', name));
    }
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
