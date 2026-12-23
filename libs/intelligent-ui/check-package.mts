import {
  readdir,
  mkdtemp,
  readFile,
  writeFile,
  rm,
  symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
const cwd = await mkdtemp(resolve(tmpdir(), 'threadplane-ui-'));
const out = resolve('../../dist/packages/intelligent-ui');
const source = await readFile('demo/studio.txt', 'utf8');
try {
  const run = (file: string, args: string[], input?: string) =>
    execFileSync(file, args, { cwd, input, encoding: 'utf8' });
  const [pack] = JSON.parse(
    run('npm', ['pack', out, '--ignore-scripts', '--json'])
  );
  assert.ok(
    !pack.files.some((f: { path: string }) =>
      /spec\.ts|\.env|\.map$|openai|node_modules/.test(f.path)
    )
  );
  await writeFile(
    resolve(cwd, 'package.json'),
    '{"type":"module","private":true}'
  );
  run('npm', [
    'install',
    '--offline',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    './' + pack.filename,
  ]);
  const bin = resolve(cwd, 'node_modules/.bin/threadplane-ui');
  run(bin, ['assets', 'public/runtime']);
  const staged = await readdir(resolve(cwd, 'public/runtime'));
  for (const name of ['compiler.js', 'cli.js', 'package.json'])
    assert.ok(!staged.includes(name));
  const packedPaths = new Set(pack.files.map((f: { path: string }) => f.path));
  const manifest = JSON.parse(
    await readFile(resolve(out, 'package.json'), 'utf8')
  );
  assert.deepEqual(
    packedPaths,
    new Set(['package.json', ...manifest.files]),
    'Unexpected files in npm tarball'
  );
  assert.deepEqual(
    [...packedPaths].filter((name) => String(name).startsWith('chunks/')),
    ['chunks/fallback.js']
  );
  for (const file of [
    'worker.js',
    'index.js',
    'engine.wasm',
    'quickjs-8m.wasm',
    ...manifest.files.filter((name: string) => name.startsWith('chunks/')),
  ]) {
    assert.ok(packedPaths.has(file), 'Missing browser asset: ' + file);
    assert.deepEqual(
      await readFile(resolve(cwd, 'public/runtime', file)),
      await readFile(resolve(out, file))
    );
  }
  // The feed, the message sources and the framework bindings reach the
  // compiler only through one dynamic import of the packaged entry, which
  // must itself run in a browser.
  for (const file of manifest.files.filter(
    (name: string) =>
      name.endsWith('.js') &&
      /^(messages|part-feed|binding|react|angular|view\/)/.test(name)
  )) {
    const text = await readFile(resolve(out, file), 'utf8');
    assert.ok(text.length < 16384, file + ' inlines the compiler');
    assert.doesNotMatch(text, /@babel|JSXOpeningElement/, file);
  }
  for (const file of ['messages.js', 'part-feed.js'])
    assert.match(
      await readFile(resolve(out, file), 'utf8'),
      /import\("\.\/compiler\.js"\)/,
      file
    );
  // Registering with chat loads no renderer. Each registration reaches the
  // default renderer only through one dynamic import.
  for (const [file, view] of [
    ['react-chat.js', './view/react.js'],
    ['angular-chat.js', './view/angular.js'],
  ]) {
    const text = await readFile(resolve(out, file), 'utf8');
    assert.ok(text.includes('import("' + view + '")'), file + ' is not lazy');
    assert.ok(
      !new RegExp('from\\s*["\']' + view.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).test(text),
      file + ' imports the renderer eagerly'
    );
  }
  // Angular components ship partially compiled, never as JIT decorators.
  for (const file of ['angular-chat.js', 'view/angular.js'])
    assert.match(
      await readFile(resolve(out, file), 'utf8'),
      /ɵɵngDeclareComponent/,
      file
    );
  assert.doesNotMatch(
    await readFile(resolve(out, 'compiler.js'), 'utf8'),
    /from\s*["']node:|\brequire\(/,
    'The compiler entry must not need Node'
  );
  const guide = await readFile('package/README.md', 'utf8');
  const example = guide.split('```txt\n')[1].split('```')[0];
  assert.match(run(bin, ['check', '-'], example), /2 revisions/);
  assert.match(run(bin, ['check', '-'], source), /7 revisions/);
  const stream = run(bin, ['compile', '-'], source);
  await writeFile(resolve(cwd, 'stream.ndjson'), stream);
  for (const invalid of [
    '<stack>',
    '<stack>\n<text value={globalThis.name} />\n</stack>',
    '<stack>\n<metric label="Cost" value={123} />\n</stack>',
  ]) {
    const result = spawnSync(bin, ['compile', '-'], {
      cwd,
      input: invalid,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
  await writeFile(
    resolve(cwd, 'consumer.mts'),
    `import {createAnswer,createWorkerPool,readAnswerStream,validateFrame,type Frame,type Program} from '@threadplane/intelligent-ui';
import {compileAnswer,createCompiler} from '@threadplane/intelligent-ui/compiler';
import {createWorkflow,lightweight} from '@threadplane/intelligent-ui/effects';
createWorkflow({resource:'rooms',command:'hold',interpreter:lightweight,
  load:async args => args[0],run:async rooms => rooms.toFixed(),onChange:state => state.receipt?.trim()}).dispose();
const trip = createWorkflow({resource:'preview',command:'move',allowedInputs:['stop'],
  dependencies:{stop:{load:async ()=>42}},
  load:async (args,signal,inputs)=>Number(inputs.get('stop'))+args[0],
  canRun:total=>total>0,run:async total=>total.toFixed(),onChange:s=>s.failedResource?.trim()});
trip.refresh('stop');trip.clearReceipt();trip.dispose();
const programs:Program[]=compileAnswer('source');
const pool=createWorkerPool({size:2});
const answer=createAnswer({pool,onFrame(frame:Frame){for(const node of frame.nodes) if(node.type==='chart') node.points.map(([k,v])=>k+v.toFixed(2))},onError(){}});
const compiler=createCompiler(p=>answer.install(p));
compiler.push(''); compiler.finish();
answer.install(programs[0]);await answer.whenFrame(1);answer.input(0,1);
answer.dispose();pool.dispose();
// @ts-expect-error The trusted internal fixture mode is not a public program.
answer.install({kind:'full',revision:1,source:'arbitrary'});
// @ts-expect-error A pool controls its own memory mode.
createAnswer({pool,compact:true,onFrame(){},onError(){}});
void readAnswerStream;void validateFrame;`
  );
  await writeFile(
    resolve(cwd, 'server.mts'),
    `import {compileAnswer, instructions, messageInstructions, type Program} from '@threadplane/intelligent-ui/compiler';
     const result: Program[] = compileAnswer('source'); void result;
     const text: string = instructions() + messageInstructions(); void text;`
  );
  try {
    run(process.execPath, [
      resolve('../../node_modules/typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--module',
      'nodenext',
      '--target',
      'es2022',
      '--lib',
      'es2022',
      'server.mts',
    ]);
    run(process.execPath, [
      resolve('../../node_modules/typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--module',
      'nodenext',
      '--target',
      'es2022',
      'consumer.mts',
    ]);
  } catch (e) {
    console.error(String((e as { stdout?: string }).stdout));
    throw e;
  }
  run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import {readAnswerStream,createWorkerPool} from '@threadplane/intelligent-ui';
 import {lightweight} from '@threadplane/intelligent-ui/effects';
 await lightweight.sleep(1,new AbortController().signal);
 import {compileAnswer} from '@threadplane/intelligent-ui/compiler';
 import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
 const events=[]; await readAnswerStream(new Response(readFileSync('stream.ndjson')).body,e=>events.push(e));
 assert.deepEqual(events.pop(),{type:'done',revision:7});
 assert.deepEqual(events.map(e=>e.program),compileAnswer(readFileSync(0,'utf8')));
 const pool=createWorkerPool();assert.equal(pool.size,0);pool.dispose();`,
    ],
    source
  );
  // One block compiled from the part a row holds, with no request and no
  // serialized round trip, matches server validation of the same message.
  assert.equal(
    run(bin, ['instructions', '--message']),
    run(process.execPath, [
      '--input-type=module',
      '-e',
      `import {messageInstructions} from '@threadplane/intelligent-ui/compiler';
 console.log(messageInstructions());`,
    ])
  );
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import {createPartFeed} from '@threadplane/intelligent-ui/messages';
 import {compileMessage} from '@threadplane/intelligent-ui/compiler';
 import assert from 'node:assert/strict';
 globalThis.fetch=()=>{throw Error('A feed never makes a request')};
 const source='function Answer() {\\n  const [n, setN] = useState(2)\\n  return (\\n    <stack>\\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\\n      <text>{n * 3 + " pieces"}</text>\\n    </stack>\\n  )\\n}';
 const part=(text,phase)=>({type:'interactive',key:'0:0',index:0,position:1,epoch:0,source:text,phase});
 const feed=createPartFeed(); const events=[];
 const done=feed.source.open(e=>events.push(e),new AbortController().signal);
 for(let end=1;end<source.length;end+=5){feed.update(part(source.slice(0,end),'streaming'));await new Promise(r=>setTimeout(r))}
 feed.update(part(source,'complete')); await done; feed.dispose();
 const [programs]=compileMessage('Intro.\\n\\n\`\`\`threadplane-ui-v1\\n'+source+'\\n\`\`\`\\n\\nDone.');
 assert.equal(programs.length,2);
 assert.deepEqual(events,[...programs.map(program=>({type:'program',program})),{type:'done',revision:2}]);`,
  ]);
  // Core and the Node compiler were verified without framework peers. Make
  // the workspace peers available only to the separate adapter consumer.
  for (const name of [
    'effect',
    'react',
    'react-dom',
    '@types',
    '@angular',
    'rxjs',
    'tslib',
  ]) {
    await symlink(
      resolve('../../node_modules', name),
      resolve(cwd, 'node_modules', name),
      'junction'
    );
  }
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import {effectInterpreter} from '@threadplane/intelligent-ui/effect';
     const result = await effectInterpreter.run(async () => 42, new AbortController().signal, 1000);
     if (result !== 42) throw Error('Effect adapter failed');`,
  ]);
  await writeFile(
    resolve(cwd, 'adapters.mts'),
    await readFile('e2e/consumer.mts.txt')
  );
  // Compile the actual snippets a consumer can copy from the packed guide.
  const packedGuide = await readFile(
    resolve(cwd, 'node_modules/@threadplane/intelligent-ui/README.md'),
    'utf8'
  );
  const snippet = (section: string) =>
    packedGuide
      .split('## ' + section + '\n')[1]
      .split(/```tsx?\n/)[1]
      .split('```')[0];
  await writeFile(
    resolve(cwd, 'parts.mts'),
    `import {intelligentUi, usePartAnswer, type InteractivePart} from '@threadplane/intelligent-ui/react';
import {injectPartAnswer, type AnswerSignals} from '@threadplane/intelligent-ui/angular';
import {signal} from '@angular/core';
const part: InteractivePart = {type:'interactive',key:'0:0',index:0,position:1,epoch:0,source:'',phase:'streaming'};
export function Block() { const answer = usePartAnswer(part); answer.retry(); return answer.status === 'ready' ? answer.frame?.revision : null; }
export function inject(): AnswerSignals { return Math.random() ? injectPartAnswer(signal(part)) : injectPartAnswer(part, {compact: true}); }
// The tracker factory passes through with its own type, and this package
// needs no content package installed to say so.
const tracker = () => ({update: (text: string) => [text]});
export const eager: {readonly parts?: typeof tracker} = intelligentUi({accepts: () => true, parts: tracker});
export const lazy: {readonly parts?: () => never} = intelligentUi({accepts: () => true});
// @ts-expect-error A part is required. Pass a source to useAnswer instead.
usePartAnswer(null);`
  );
  await writeFile(resolve(cwd, 'quote.tsx'), snippet('React'));
  await writeFile(resolve(cwd, 'quote.ts'), snippet('Angular'));
  await writeFile(
    resolve(cwd, 'blocks.tsx'),
    snippet('Default renderer in React')
  );
  await writeFile(
    resolve(cwd, 'blocks.ts'),
    snippet('Default renderer in Angular')
  );
  await writeFile(
    resolve(cwd, 'rooms.mts'),
    snippet('Reactive resources and commands')
  );
  await writeFile(
    resolve(cwd, 'tsconfig.angular.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        experimentalDecorators: true,
        module: 'nodenext',
        target: 'es2022',
        types: [],
      },
      angularCompilerOptions: { strictTemplates: true },
      files: ['quote.ts', 'blocks.ts'],
    })
  );
  try {
    run(process.execPath, [
      resolve('../../node_modules/typescript/bin/tsc'),
      '--strict',
      '--noEmit',
      '--module',
      'nodenext',
      '--target',
      'es2022',
      '--jsx',
      'react-jsx',
      '--types',
      'react,react-dom',
      'adapters.mts',
      'parts.mts',
      'rooms.mts',
      'quote.tsx',
      'blocks.tsx',
    ]);
    run(resolve('../../node_modules/.bin/ngc'), [
      '-p',
      'tsconfig.angular.json',
    ]);
  } catch (e) {
    console.error(String((e as { stdout?: string }).stdout));
    throw e;
  }
  // An application's bundler decides what the first download holds, and one
  // that splits by file (esbuild, so every Angular application) moves a
  // whole lazy chunk into it when the entry statically reaches one module
  // of that chunk, used or not. Registering with chat through the chat
  // entry must leave the renderer, its style sheet and the binding out of
  // the first download.
  const { build: bundle } = await import('esbuild');
  for (const [framework, register] of [
    ['react', 'intelligentUi'],
    ['angular', 'intelligentUiRenderer'],
  ]) {
    const entry = 'register-' + framework + '.mjs';
    await writeFile(
      resolve(cwd, entry),
      `import {${register}} from '@threadplane/intelligent-ui/${framework}/chat';
export const slot = ${register}({accepts: () => true});`
    );
    const result = await bundle({
      absWorkingDir: cwd,
      entryPoints: [entry],
      outdir: resolve(cwd, 'split-' + framework),
      bundle: true,
      splitting: true,
      format: 'esm',
      write: false,
      metafile: true,
      logLevel: 'silent',
      external: ['@angular/*', 'react', 'react-dom', 'rxjs', 'rxjs/*'],
    });
    const outputs = result.metafile.outputs;
    const text = new Map(
      result.outputFiles.map((file) => [file.path, file.text])
    );
    const renders = (name: string) =>
      text.get(resolve(cwd, name))?.includes('tp-answer-view');
    const first = new Set<string>();
    const queue = Object.keys(outputs).filter(
      (name) => outputs[name].entryPoint === entry
    );
    assert.equal(queue.length, 1, 'No entry chunk for ' + entry);
    for (let name = queue.pop(); name; name = queue.pop()) {
      if (first.has(name)) continue;
      first.add(name);
      for (const next of outputs[name].imports)
        if (next.kind === 'import-statement' && !next.external)
          queue.push(next.path);
    }
    assert.deepEqual(
      [...first].filter(renders),
      [],
      framework + ': registering puts the renderer in the first download'
    );
    assert.ok(
      Object.keys(outputs).some((name) => !first.has(name) && renders(name)),
      framework + ': the renderer is not in a lazy chunk'
    );
  }
  if (process.argv.includes('--browser')) {
    const { checkDistribution } = await import('./e2e/distribution');
    const rooms = run(
      bin,
      ['compile', '-'],
      await readFile('demo/rooms.txt', 'utf8')
    );
    await checkDistribution(cwd, stream, rooms, 'public/runtime');
    const { build } = await import('vite');
    await writeFile(
      resolve(cwd, 'entry.js'),
      "export * from '@threadplane/intelligent-ui';"
    );
    await build({
      root: cwd,
      configFile: false,
      publicDir: false,
      base: '/example/nested/',
      build: {
        rollupOptions: {
          input: {
            index: resolve(cwd, 'entry.js'),
            adapters: resolve(cwd, 'adapters.mts'),
          },
          preserveEntrySignatures: 'strict',
          output: { entryFileNames: '[name].js' },
        },
      },
    });
    await checkDistribution(cwd, stream, rooms, 'dist');
  }
  console.log(
    'Packed install, strict consumer declarations, CLI and stream round trip passed',
    pack.filename,
    pack.size,
    'bytes'
  );
} finally {
  await rm(cwd, { recursive: true, force: true });
}
