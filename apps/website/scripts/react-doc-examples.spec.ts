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
const localChat = join('chat', 'getting-started', 'try-without-a-backend.mdx');
const renderProps = join('chat', 'guides', 'render-props.mdx');
const renderAssets = new Map([
  ['Review.tsx', ['cards.ts', 'react-cards.tsx']],
  ['App.tsx', ['examples.ts', 'react-examples.tsx']],
  ['VolumeComparison.tsx', ['volume.ts', 'react-volume.tsx']],
]);

it('compiles each React guide example independently against the public APIs', () => {
  const directory = mkdtempSync(join(repo, '.threadplane-react-doc-examples-'));
  try {
    const files = [join(repo, 'node_modules/vite/client.d.ts')];
    function writeApp(folder: string, sources: Map<string, string>) {
      mkdirSync(folder);
      for (const [name, code] of sources) {
        const file = join(folder, name);
        writeFileSync(file, code);
        files.push(file);
      }
    }

    for (const page of readdirSync(docs, {
      recursive: true,
      encoding: 'utf8',
    })) {
      if (!page.endsWith('.mdx')) continue;
      const source = readFileSync(join(docs, page), 'utf8');
      const fences =
        /^(`{3}|~{3})(tsx?|typescript)\b([^\r\n]*)\r?\n([\s\S]*?)^\1\s*$/gm;
      if (page === localChat || page === renderProps) {
        const blocks = [...source.matchAll(fences)];
        const examples = (name: string) =>
          blocks
            .filter((match) => match[3].includes(`title="src/${name}"`))
            .map((match) => match[4]);
        if (page === renderProps) {
          const variants = examples('TripChat.tsx');
          const forecast = readFileSync(
            join(repo, 'apps/website/chat-gallery/Forecast.tsx'),
            'utf8'
          );
          const weather = readFileSync(
            join(repo, 'apps/website/public/quickstart/weather.ts'),
            'utf8'
          );
          expect(examples('Forecast.tsx')).toEqual([forecast]);
          expect(variants).toHaveLength(4);
          expect(examples('App.tsx')).toHaveLength(1);
          expect(examples('city.tsx')).toHaveLength(1);
          expect(blocks).toHaveLength(7);
          for (const [i, variant] of variants.entries()) {
            writeApp(
              join(directory, `render-props-${i}`),
              new Map([
                ['App.tsx', examples('App.tsx')[0]],
                ['TripChat.tsx', variant],
                ['Forecast.tsx', forecast],
                ['weather.ts', weather],
                ['city.tsx', examples('city.tsx')[0]],
              ])
            );
          }
          continue;
        }
        const scripts = examples('trip.ts');
        expect(scripts).toHaveLength(3);
        expect(examples('App.tsx')).toHaveLength(1);
        expect(examples('trip.test.ts')).toHaveLength(1);
        expect(blocks).toHaveLength(5);
        // Each tab replaces trip.ts. The Stop test uses the slow reply.
        for (const [i, script] of scripts.entries()) {
          const sources = new Map([
            ['trip.ts', script],
            ['App.tsx', examples('App.tsx')[0]],
          ]);
          if (i === 0) sources.set('trip.test.ts', examples('trip.test.ts')[0]);
          writeApp(join(directory, `local-chat-${i}`), sources);
        }
        continue;
      }
      if (page === join('a2ui', quickstart) || page === join('answer-ui', quickstart)) {
        const files = new Map<string, string>();
        for (const block of source.matchAll(fences)) {
          const title = block[3].match(/\btitle="([^"]+)"/)?.[1];
          if (!title) throw new Error(`Missing file name in ${page}`);
          files.set(title, block[4]);
        }
        const library = page.split(sep)[0];
        expect([...files.keys()]).toEqual(library === 'a2ui'
          ? ['booking.ts', 'GuestForm.tsx', 'App.tsx']
          : ['scripted-reply.ts', 'App.tsx', 'prompt.ts']);
        writeApp(join(directory, library + '-quickstart'), files);
        continue;
      }
      const app = new Map<string, string>();
      for (const match of source.matchAll(fences)) {
        const line = source.slice(0, match.index).split('\n').length + 1;
        const stem = join(directory, `${page.replaceAll(sep, '-')}-L${line}`);
        const title = match[3].match(/\btitle="([^"]+)"/)?.[1];
        const assets = title && renderAssets.get(title);
        if (page.startsWith('render' + sep) && title && assets) {
          const sources = new Map([[title, match[4]]]);
          for (const name of assets) {
            sources.set(
              name,
              readFileSync(
                join(repo, 'apps/website/public/quickstart/render', name),
                'utf8'
              )
            );
          }
          writeApp(stem, sources);
          continue;
        }
        if (page === join('render', quickstart) && title === 'src/App.tsx') {
          const plans = [...source.matchAll(fences)].filter((block) =>
            block[3].includes('title="plan.ts"')
          );
          expect(plans).toHaveLength(2);
          for (const [index, plan] of plans.entries()) {
            writeApp(
              stem + '-' + index,
              new Map([
                ['plan.ts', plan[4]],
                ['App.tsx', match[4]],
              ])
            );
          }
          continue;
        }
        if (
          (page === join('render', 'getting-started', 'introduction.mdx') ||
            page === join('render', 'concepts', 'how-it-works.mdx')) &&
          title === 'Dashboard.tsx'
        ) {
          const asset = (name: string) =>
            readFileSync(
              join(repo, 'apps/website/public/quickstart', name),
              'utf8'
            );
          const dashboard = new Map([
            ['Dashboard.tsx', match[4]],
            ['charts.tsx', asset('react-charts.tsx')],
            ['flight-plot.ts', asset('flight-plot.ts')],
          ]);
          if (page === join('render', 'concepts', 'how-it-works.mdx')) {
            const morning = [...source.matchAll(fences)].find((block) =>
              block[3].includes('title="report.ts"')
            );
            if (!morning) throw new Error(`Missing report.ts in ${page}`);
            dashboard.set('report.ts', morning[4]);
          }
          writeApp(stem, dashboard);
          continue;
        }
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
          writeApp(stem, app);
          continue;
        }
        const ext = match[2] === 'tsx' ? 'tsx' : 'ts';
        const file = `${stem}.${ext}`;
        writeFileSync(file, match[4]);
        files.push(file);
      }
    }
    // Starter, three adapters, client tool, tool card, three replies, four render prop variants, two plans, five render guides, A2UI and Answer UI.
    expect(files.filter((file) => basename(file) === 'App.tsx')).toHaveLength(
      22
    );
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
