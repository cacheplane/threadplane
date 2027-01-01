import {
  readdir,
  mkdir,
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
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { guestTraces } from './package/minify-text.mjs';
const cwd = await mkdtemp(resolve(tmpdir(), 'answer-ui-'));
const out = resolve('../../dist/libs/answer-ui');
const source = await readFile('demo/studio.txt', 'utf8');
try {
  const run = (file: string, args: string[], input?: string) =>
    execFileSync(file, args, { cwd, input, encoding: 'utf8' });
  const [pack, middleware] = JSON.parse(
    run('npm', [
      'pack',
      out,
      resolve('../../dist/libs/middleware'),
      '--ignore-scripts',
      '--json',
    ])
  );
  assert.equal(pack.name, '@threadplane/answer-ui');
  assert.equal(middleware.name, '@threadplane/middleware');
  assert.ok(
    !pack.files.some((f: { path: string }) =>
      /spec\.ts|\.env|\.map$|openai|node_modules|^eval\//.test(f.path)
    )
  );
  await writeFile(
    resolve(cwd, 'package.json'),
    '{"type":"module","private":true}'
  );
  run('npm', [
    'install',
    // CI restores node_modules without npm's registry cache. A fresh consumer
    // still needs the published Pretable dependency declared by the tarball.
    '--prefer-offline',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    './' + pack.filename,
  ]);
  const bin = resolve(cwd, 'node_modules/.bin/answer-ui');
  run(bin, ['assets', 'public/runtime']);
  const staged = await readdir(resolve(cwd, 'public/runtime'));
  for (const name of [
    'compiler.js',
    'compiler-core.js',
    'page-compiler.js',
    'cli.js',
    'control-replay.js',
    'package.json',
  ])
    assert.ok(!staged.includes(name));
  assert.ok(!staged.some(file => file.startsWith('server-')));
  // Both the Node and Python adapters use this same isolated replay engine.
  run(process.execPath, [
    '--input-type=module', '-e',
    `import { createControlReplay, createControlContinuityCheck } from '@threadplane/answer-ui/control-replay';
     import { createHash } from 'node:crypto';
     import { execFileSync } from 'node:child_process';
     import assert from 'node:assert/strict';
     const previous = {id: 'reply', content: [
       '~~~answer-ui-v1',
       'function Answer(){',
       '  const [n, setN] = useState(2)',
       '  return <stack><input type="range" min={1} max={9} label="Rows" value={n} onChange={setN}/><metric label="Dots" value={n*3}/></stack>',
       '}', '~~~',
     ].join('\\n')};
     const claim = {message: previous.id, revision: createHash('sha256').update(previous.content).digest('hex'), block:0, controls:[{label:'Rows',value:4}]};
     const replay = await createControlReplay();
     const expected = replay(previous, claim);
     assert.equal(expected.controls[0].value, 4);
     assert.deepEqual(expected.outputs, [{label:'Dots',value:'12'}]);
     const check = await createControlContinuityCheck();
     assert.equal(check(expected, previous.content).preserved, false);
     assert.equal(check(expected, previous.content.replace('useState(2)', 'useState(4)'), {
       probes: [{ label: 'Rows', value: 5, output: 'Dots', expected: 15 }],
     }).pass, true);
     const run = () => JSON.parse(execFileSync(process.argv[1], ['replay-controls','-'], {
       input: JSON.stringify({previous,claim}), encoding:'utf8',
     }));
     assert.deepEqual(run(), expected);
     claim.controls[0].value = 40;
     assert.equal(run(), null);`,
    bin,
  ]);
  const packedPaths = new Set(pack.files.map((f: { path: string }) => f.path));
  for (const file of pack.files as { path: string }[]) {
    if (!file.path.endsWith('.d.ts') && !file.path.endsWith('.js')) continue;
    const content = await readFile(
      resolve(cwd, 'node_modules/@threadplane/answer-ui', file.path),
      'utf8'
    );
    assert.doesNotMatch(
      content,
      /planMessageInstructions|capabilityCatalog|AnswerUi(?:AgentContext|InstructionPlan|SemanticProposal|Selection)|followUpIntent|eval\/legacy/,
      file.path + ' contains a benchmark policy or type'
    );
  }
  const manifest = JSON.parse(
    await readFile(resolve(out, 'package.json'), 'utf8')
  );
  // `npm publish` drops a command whose path starts with './', and `npm pack`
  // keeps it, so installing the tarball does not show that it is gone.
  for (const [name, path] of Object.entries(manifest.bin))
    assert.ok(packedPaths.has(path), `npm would drop the command ${name}`);
  assert.deepEqual(
    packedPaths,
    new Set(['package.json', ...manifest.files]),
    'Unexpected files in npm tarball'
  );
  assert.deepEqual(
    [...packedPaths]
      .filter((name) => String(name).startsWith('chunks/'))
      .sort(),
    ['chunks/engine.js', 'chunks/worker-self.js', 'chunks/worker-text.js']
  );
  // Apps name these three themselves.
  for (const path of ['./worker.js', './engine.wasm', './quickjs-8m.wasm']) {
    assert.ok(manifest.exports[path], path + ' is not exported');
    assert.ok(packedPaths.has(path.slice(2)), path + ' is not packed');
  }
  for (const file of [
    'worker.js',
    'index.js',
    ...manifest.files.filter((name: string) => name.startsWith('chunks/')),
  ]) {
    assert.ok(packedPaths.has(file), 'Missing browser asset: ' + file);
    assert.deepEqual(
      await readFile(resolve(cwd, 'public/runtime', file)),
      await readFile(resolve(out, file))
    );
  }
  // Jest asks for `require`, and finds an export only through `default`.
  for (const [name, entry] of Object.entries(
    manifest.exports as Record<string, { import?: string; default?: string }>
  ))
    if (entry.import) assert.equal(entry.default, entry.import, name);
  // The feed, the message sources and the framework bindings reach the
  // compiler only through one dynamic import of its own file, which must
  // itself run in a browser.
  for (const file of manifest.files.filter(
    (name: string) =>
      name.endsWith('.js') &&
      /^(messages|part-feed|binding|react|angular|view\/)/.test(name)
  )) {
    const text = await readFile(resolve(out, file), 'utf8');
    // The compiler is over a megabyte. A binding is a few kilobytes, and one
    // file of the renderer that draws a plot, lays out a graph or sets a
    // formula is some tens of them. The rules of all of it are one text.
    const most =
      file === 'view/styles.js'
        ? 262144
        : file.startsWith('view/')
        ? 65536
        : 16384;
    assert.ok(text.length < most, file + ' inlines the compiler');
    assert.doesNotMatch(text, /@babel|JSXOpeningElement/, file);
  }
  for (const file of ['messages.js', 'part-feed.js'])
    assert.match(
      await readFile(resolve(out, file), 'utf8'),
      /import\("\.\/page-compiler\.js"\)/,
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
      !new RegExp(
        'from\\s*["\']' + view.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
      ).test(text),
      file + ' imports the renderer eagerly'
    );
  }
  // Node and a browser load these files as they are, and neither guesses an
  // extension. A bundler does, so a build of an example cannot see this.
  for (const file of manifest.files.filter((name: string) =>
    /\.(js|d\.ts)$/.test(name)
  )) {
    const text = await readFile(resolve(out, file), 'utf8');
    const { importedFiles } = ts.preProcessFile(text, true, true);
    assert.deepEqual(
      importedFiles
        .map((name) => name.fileName)
        .filter((name) => /^\.\.?\//.test(name) && !/\.(js|wasm)$/.test(name)),
      [],
      file + ' has a relative import without an extension'
    );
  }
  // A bundler looks for every file that one of these names. Only webpack,
  // Rspack and Next need one, and they know it by exactly this expression.
  const named = async (file: string) =>
    (await readFile(resolve(out, file), 'utf8')).match(
      /new (?:Worker|URL)\([^()]*["'][^()]*import\.meta\.url\)/g
    ) ?? [];
  assert.deepEqual(await named('index.js'), [
    'new URL("./worker.js",import.meta.url)',
  ]);
  for (const file of ['worker.js', 'chunks/worker-self.js'])
    assert.deepEqual(await named(file), [], file + ' names another file');
  // Angular components ship partially compiled, never as JIT decorators.
  for (const file of ['angular-chat.js', 'view/angular.js'])
    assert.match(
      await readFile(resolve(out, file), 'utf8'),
      /ɵɵngDeclareComponent/,
      file
    );
  const compilers = Object.fromEntries(
    await Promise.all(
      ['compiler.js', 'compiler-core.js', 'page-compiler.js'].map(
        async (file) => [file, await readFile(resolve(out, file), 'utf8')]
      )
    )
  ) as Record<string, string>;
  for (const [file, text] of Object.entries(compilers))
    assert.doesNotMatch(
      text,
      /from\s*["']node:|\brequire\(/,
      file + ' must not need Node'
    );
  // A page downloads the last two, and needs no instructions for a model.
  const { messageInstructions } = (await import(
    pathToFileURL(resolve(out, 'compiler.js')).href
  )) as typeof import('./src/compiler-api');
  const sentences = messageInstructions()
    .split('\n')
    .filter((line) => line.length > 80 && !/[\\`'"]/.test(line));
  const holds = (text: string, pieces: readonly string[]) =>
    pieces.filter((piece) => text.includes(piece));
  assert.ok(sentences.length > 5);
  assert.ok(holds(compilers['compiler.js'], sentences).length > 5);
  for (const file of ['compiler-core.js', 'page-compiler.js'])
    assert.deepEqual(holds(compilers[file], sentences), [], file);
  // Browser workers carry the isolated guest. The CLI and server replay
  // share one additional copy, never staged with the browser assets.
  const { source: written, packed } = await guestTraces();
  assert.ok(written.length > 500 && packed.length > 500);
  const serverGuests: string[] = [];
  for (const file of manifest.files.filter(
    (name: string) => name.endsWith('.js') && !/worker|^chunks\/engine/.test(name)
  )) {
    const text = await readFile(resolve(out, file), 'utf8');
    const copies = holds(text, packed).length;
    assert.equal(holds(text, written).length, 0, file + ' has an unminified guest');
    if (file.startsWith('server-') && copies > packed.length * 0.9) {
      serverGuests.push(file);
    } else {
      assert.equal(copies, 0, file + ' has unexpected guest code');
    }
  }
  assert.equal(serverGuests.length, 1, 'Expected a single shared server guest');
  for (const entry of ['cli.js', 'control-replay.js']) {
    const text = await readFile(resolve(out, entry), 'utf8');
    assert.ok(text.includes('./' + serverGuests[0]), entry + ' should use the shared guest');
  }
  for (const file of ['worker.js', 'chunks/worker-self.js']) {
    const text = await readFile(resolve(out, file), 'utf8');
    assert.ok(holds(text, packed).length > packed.length * 0.9, file);
    assert.deepEqual(holds(text, written), [], file + ' has it as written');
  }
  // Everything below reads the guide the package ships.
  const pages = ['README.md', 'REFERENCE.md'];
  const installed = resolve(cwd, 'node_modules/@threadplane/answer-ui');
  const texts = await Promise.all(
    pages.map((page) => readFile(resolve(installed, page), 'utf8'))
  );
  const guide = texts.join('\n');
  // A link from one page to a heading of either has to name a real one.
  const headings = texts.map(
    (text) =>
      new Set(
        [...text.matchAll(/^#{2,4} (.+)$/gm)].map(([, heading]) =>
          heading
            .toLowerCase()
            .replace(/[^\w -]/g, '')
            .replaceAll(' ', '-')
        )
      )
  );
  for (const [n, text] of texts.entries())
    for (const [link, page, anchor] of text.matchAll(
      /\]\(((?:README|REFERENCE)\.md)?#([\w-]+)\)/g
    ))
      assert.ok(
        headings[page ? pages.indexOf(page) : n].has(anchor),
        pages[n] + ' links to nothing: ' + link
      );
  const example = guide.split('```txt\n:::logic')[1].split('```')[0];
  assert.match(run(bin, ['check', '-'], ':::logic' + example), /2 revisions/);
  // The message a newcomer copies, and each whole program in the guide.
  const message = guide.split('````markdown\n')[1].split('````')[0];
  const programs = [
    ...guide.matchAll(/```jsx\n([^`]*function Answer\(\)[^`]*)```/g),
    ...guide.matchAll(/ source: `([^`]*)`/g),
  ].map(([, program]) => program);
  assert.equal(programs.length, 3);
  for (const text of [
    message,
    ...programs.map((p) => '```answer-ui-v1\n' + p + '\n```\n'),
  ])
    assert.match(run(bin, ['check-message', '-'], text), /1 interactive/);
  // An install line that names another release than the peer does not resolve.
  const release = manifest.peerDependencies['@threadplane/core'];
  assert.equal(manifest.version, release);
  const installs = guide.match(/@threadplane\/[a-z-]+@[^\s`]+/g) ?? [];
  assert.ok(installs.length > 3);
  for (const name of installs)
    assert.ok(
      name.endsWith('@' + release),
      `README.md installs ${name}, but the release is ${release}`
    );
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
    `import {createAnswerUi,createWorkerPool,readAnswerUiStream,validateFrame,type Frame,type Program,type ViewItem,type AnswerUiBindingOptions,type AnswerUiEvent} from '@threadplane/answer-ui';
const options: AnswerUiBindingOptions = {
  workers: 'visible',
  onEvent(event: AnswerUiEvent) {
    if (event.type === 'error') event.code.toUpperCase();
    // @ts-expect-error Lifecycle events do not expose answer content.
    void event.frame;
  }
};
const section: Pick<ViewItem,'tag'|'plane'|'vertices'> = {
  tag:'solid', vertices:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]], plane:[0,0,1,0.5]
};
const stack: Pick<ViewItem,'tag'|'calls'> = {tag:'frames', calls:[['visit',1,[['index',0]]]]};
import {compileAnswerUi,createCompiler} from '@threadplane/answer-ui/compiler';
import {createMarkdownTable} from '@threadplane/answer-ui/tables';
const table=createMarkdownTable();
table.rows([{id:1,isHeader:false,children:[{text:'Name'}]}]);
await table.connect();
table.dispose();
import {createWorkflow,lightweight} from '@threadplane/answer-ui/effects';
createWorkflow({resource:'rooms',command:'hold',interpreter:lightweight,
  load:async args => args[0],run:async rooms => rooms.toFixed(),onChange:state => state.receipt?.trim()}).dispose();
const trip = createWorkflow({resource:'preview',command:'move',allowedInputs:['stop'],
  dependencies:{stop:{load:async ()=>42}},
  load:async (args,signal,inputs)=>Number(inputs.get('stop'))+args[0],
  canRun:total=>total>0,run:async total=>total.toFixed(),onChange:s=>s.failedResource?.trim()});
trip.refresh('stop');trip.clearReceipt();trip.dispose();
const programs:Program[]=compileAnswerUi('source');
const pool=createWorkerPool({size:2});
const answer=createAnswerUi({pool,onFrame(frame:Frame){for(const node of frame.nodes) if(node.type==='chart') node.points.map(([k,v])=>k+v.toFixed(2))},onError(){}});
const compiler=createCompiler(p=>answer.install(p));
compiler.push(''); compiler.finish();
answer.install(programs[0]);await answer.whenFrame(1);answer.input(0,1);
answer.dispose();pool.dispose();
// @ts-expect-error The trusted internal fixture mode is not a public program.
answer.install({kind:'full',revision:1,source:'arbitrary'});
// @ts-expect-error A pool controls its own memory mode.
createAnswerUi({pool,compact:true,onFrame(){},onError(){}});
void readAnswerUiStream;void validateFrame;`
  );
  await writeFile(
    resolve(cwd, 'server.mts'),
    `import {applyCorrection, checkMessage, compileAnswerUi, correctionRequest, instructions, messageInstructions, type BlockDiagnostic, type Program} from '@threadplane/answer-ui/compiler';
     // @ts-expect-error The compiler no longer selects a plan.
     import {planMessageInstructions} from '@threadplane/answer-ui/compiler';
     // @ts-expect-error Legacy proposal types are confined to benchmarks.
     import type {AnswerUiProposal} from '@threadplane/answer-ui/compiler';
     // @ts-expect-error The command and compiler only offer static instructions.
     instructions(['What changes?']);
     // @ts-expect-error Even the one-argument selector is retired.
     messageInstructions(['What changes?']);
     // @ts-expect-error A policy without question text is still dynamic.
     messageInstructions(undefined, {intent: 'agent'});
     const result: Program[] = compileAnswerUi('source'); void result;
     const wrong: readonly BlockDiagnostic[] = checkMessage('text').diagnostics; void wrong;
     const fixed: string | undefined = applyCorrection('text', correctionRequest('text')?.input ?? ''); void fixed;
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
      `import {readAnswerUiStream,createWorkerPool} from '@threadplane/answer-ui';
 import {createMarkdownTable} from '@threadplane/answer-ui/tables';
 const table=createMarkdownTable();
 table.rows([{id:1,isHeader:false,children:[{text:'One'}]}]);
 if(!await table.connect()) throw Error('Missing Pretable model in the installed package');
 table.dispose();
 import {lightweight} from '@threadplane/answer-ui/effects';
 await lightweight.sleep(1,new AbortController().signal);
 import {compileAnswerUi} from '@threadplane/answer-ui/compiler';
 import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
 const events=[]; await readAnswerUiStream(new Response(readFileSync('stream.ndjson')).body,e=>events.push(e));
 assert.deepEqual(events.pop(),{type:'done',revision:7});
 assert.deepEqual(events.map(e=>e.program),compileAnswerUi(readFileSync(0,'utf8')));
 const pool=createWorkerPool();assert.equal(pool.size,0);pool.dispose();`,
    ],
    source
  );
  assert.doesNotMatch(
    run(bin, ['--help']),
    /--(?:turns|catalog|previous-block|model-intent|agent-intent)/
  );
  for (const args of [
    ['--catalog'],
    ['--turns', '-', '--previous-block'],
    ['--turns', '-', '--agent-intent'],
    ['--turns', '-', '--model-intent'],
  ]) {
    const result = spawnSync(bin, ['instructions', ...args], {
      cwd,
      input: '["private question"]',
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Use createAnswerUi/);
    assert.doesNotMatch(result.stderr, /private question/);
  }
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import * as compiler from '@threadplane/answer-ui/compiler';
     import assert from 'node:assert/strict';
     assert.equal('planMessageInstructions' in compiler, false);
     for (const render of [compiler.instructions, compiler.messageInstructions]) {
       assert.throws(() => render(['Hello']), /Use createAnswerUi/);
       assert.throws(() => render(undefined, {intent: 'agent'}), /Use createAnswerUi/);
     }`,
  ]);
  // One block compiled from the part a row holds, with no request and no
  // serialized round trip, matches server validation of the same message.
  assert.equal(
    run(bin, ['instructions', '--message']),
    run(process.execPath, [
      '--input-type=module',
      '-e',
      `import {messageInstructions} from '@threadplane/answer-ui/compiler';
 console.log(messageInstructions());`,
    ])
  );
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import {createPartFeed} from '@threadplane/answer-ui/messages';
 import {compileMessage} from '@threadplane/answer-ui/compiler';
 import assert from 'node:assert/strict';
 globalThis.fetch=()=>{throw Error('A feed never makes a request')};
 const source='function Answer() {\\n  const [n, setN] = useState(2)\\n  return (\\n    <stack>\\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\\n      <text>{n * 3 + " pieces"}</text>\\n    </stack>\\n  )\\n}';
 const part=(text,phase)=>({type:'answer-ui',key:'0:0',index:0,position:1,epoch:0,source:text,phase});
 const feed=createPartFeed(); const events=[];
 const done=feed.source.open(e=>events.push(e),new AbortController().signal);
 for(let end=1;end<source.length;end+=5){feed.update(part(source.slice(0,end),'streaming'));await new Promise(r=>setTimeout(r))}
 feed.update(part(source,'complete')); await done; feed.dispose();
 const [programs]=compileMessage('Intro.\\n\\n\`\`\`answer-ui-v1\\n'+source+'\\n\`\`\`\\n\\nDone.');
 assert.equal(programs.length,2);
 assert.deepEqual(events,[...programs.map(program=>({type:'program',program})),{type:'done',revision:2}]);`,
  ]);
  // The packed command and the packed compiler correct a message alike, and
  // the block they were not asked about is left alone.
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import {applyCorrection, checkMessage, correctionRequest} from '@threadplane/answer-ui/compiler';
 import {execFileSync} from 'node:child_process'; import assert from 'node:assert/strict';
 const fence=(s)=>'\`\`\`answer-ui-v1\\n'+s+'\\n\`\`\`';
 const good='function Answer() {\\n  return (\\n    <stack>\\n      <text>Hi</text>\\n    </stack>\\n  )\\n}';
 const message='One.\\n\\n'+fence(good)+'\\n\\n'+fence(good.replace('Hi','{missing}'))+'\\n';
 const command=(input)=>JSON.parse(execFileSync(process.argv[1],['correct-message','-'],{input:JSON.stringify(input),encoding:'utf8'}));
 assert.deepEqual(checkMessage(message).diagnostics,[{index:1,line:4,message:'Unbound name missing'}]);
 assert.deepEqual(command({message}),{request:correctionRequest(message)});
 const fixed=applyCorrection(message,good);
 assert.equal(fixed,message.replace('{missing}','Hi'));
 assert.deepEqual(command({message,reply:good}),{message:fixed});
 // The command alone runs a block, with the engine that is packed.
 const fails=fence(good.replace('Hi','{[2].find(n => n > 2).size}'));
 assert.equal(correctionRequest(fails),undefined);
 assert.match(command({message:fails}).request.input,/Line 4: Failed when it first ran/);`,
    bin,
  ]);
  // Install the actual middleware tarball only after checking the standalone
  // compiler. Resolve its LangChain peers from this checkout without fetching.
  run('npm', [
    'install',
    '--offline',
    '--legacy-peer-deps',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    './' + middleware.filename,
  ]);
  await symlink(
    resolve('../../node_modules/@langchain'),
    resolve(cwd, 'node_modules/@langchain'),
    'junction'
  );
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import assert from 'node:assert/strict';
     import {expectAnswerUi, recordAnswerUi} from '@threadplane/middleware/answer-ui/testing';
     import {delimiter, dirname} from 'node:path';
     process.env.PATH = dirname(process.argv[1]) + delimiter + process.env.PATH;
     const turns = await recordAnswerUi(['How many?'], () => '42');
     const report = expectAnswerUi(turns).ask('How many?').toSay('42').run();
     assert.deepEqual(report, {turns: 1, edits: 0});`,
    bin,
  ]);
  // A no-argument function can still satisfy TypeScript's callback type.
  // The formerly documented call must fail before invoking the model.
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import assert from 'node:assert/strict';
     import {AIMessage, HumanMessage} from '@langchain/core/messages';
     import {compileMessage, messageInstructions} from '@threadplane/answer-ui/compiler';
     import {answerUiNode, createAnswerUi} from '@threadplane/middleware/langgraph';
     const state = {messages: [new HumanMessage('Why?')]};
     const prompts = [];
     const model = {async invoke([system, question]) {
       prompts.push(system.text);
       assert.equal(question, state.messages[0]);
       return new AIMessage({id: 'answer', content: 'Answer'});
     }};
     const options = {compile: compileMessage};
     await assert.rejects(
       async () => answerUiNode(model, messageInstructions, options)(state, {}),
       /Use createAnswerUi/
     );
     assert.equal(prompts.length, 0);
     await answerUiNode(model)(state, {});
     await answerUiNode(model, messageInstructions(), options)(state, {});
     await answerUiNode(model, turns => 'Custom ' + turns[0], options)(state, {});
     assert.deepEqual(prompts, [
       createAnswerUi().prepare().instructions, messageInstructions(), 'Custom Why?'
     ]);`,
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
    `import {effectInterpreter} from '@threadplane/answer-ui/effect';
     const result = await effectInterpreter.run(async () => 42, new AbortController().signal, 1000);
     if (result !== 42) throw Error('Effect adapter failed');`,
  ]);
  // Every framework entry loads in plain Node, as a server that renders and a
  // script that writes the style sheet to a file need. Angular's components
  // are linked by the application's build, or by its compiler here.
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import assert from 'node:assert/strict';
 import {createElement as h} from 'react';
 import {renderToString} from 'react-dom/server';
 import '@angular/compiler';
 const [react, reactChat, angular, angularChat] = await Promise.all(
   ['react', 'react/chat', 'angular', 'angular/chat'].map(name => import('@threadplane/answer-ui/' + name)));
 assert.equal(typeof reactChat.answerUi, 'function');
 assert.equal(typeof angularChat.answerUi, 'function');
 for (const {answerUiStyles, viewChange, viewText} of [react, angular]) {
   assert.match(answerUiStyles, /tp-answer-ui/);
   assert.equal(typeof viewChange(0, 1), 'number');
   assert.deepEqual(viewText(1, 'a'), {item: 1, text: 'a'});
 }
 const part = {type:'answer-ui',key:'0:0',index:0,position:0,epoch:0,source:'',phase:'complete'};
 assert.match(renderToString(h(react.AnswerUiBlock, {part})), /Loading interactive block/);`,
  ]);
  await writeFile(
    resolve(cwd, 'adapters.mts'),
    await readFile('e2e/consumer.mts.txt')
  );
  // Compile the actual files a consumer can copy from the packed guide. The
  // first line of each names it.
  const examples = [
    ...guide.matchAll(/```tsx?\n(\/\/ ([\w-]+\.tsx?)\n[^]*?)```/g),
  ].map(([, text, name]) => ({ name, text }));
  assert.deepEqual(
    examples.map(({ name }) => name),
    [
      'scripted-reply.ts',
      'App.tsx',
      'app.ts',
      'part.ts',
      'Block.tsx',
      'block.ts',
      'Quote.tsx',
      'quote.ts',
      'Stepper.tsx',
      'stepper.ts',
    ]
  );
  const shared = ['scripted-reply.ts', 'part.ts'];
  // A disk that ignores case would mix up the two frameworks' files.
  for (const [folder, take] of [
    ['react-guide', (name: string) => name.endsWith('.tsx')],
    ['angular-guide', (name: string) => name.endsWith('.ts')],
  ] as const) {
    await mkdir(resolve(cwd, folder));
    for (const { name, text } of examples)
      if (take(name) || shared.includes(name))
        await writeFile(resolve(cwd, folder, name), text);
  }
  await writeFile(
    resolve(cwd, 'parts.mts'),
    `import {answerUi, useAnswerUiPart, type AnswerUiPart, type AnswerUiEvent as ReactEvent} from '@threadplane/answer-ui/react';
import {injectAnswerUiPart, type AnswerUiSignals, type AnswerUiEvent as AngularEvent} from '@threadplane/answer-ui/angular';
import {answerUi as angularChat, type AnswerUiEvent as AngularChatEvent} from '@threadplane/answer-ui/angular/chat';
import {answerUi as reactChat, type AnswerUiEvent as ReactChatEvent} from '@threadplane/answer-ui/react/chat';
import type {AnswerUiEvent, WorkerPolicy} from '@threadplane/answer-ui';
const observe = (event: AnswerUiEvent) => { event.elapsedMs.toFixed(); };
const workers: WorkerPolicy = 'visible';
angularChat({options: {workers, onEvent: (e: AngularChatEvent) => observe(e)}});
reactChat({options: {workers, onEvent: (e: ReactChatEvent) => observe(e)}});
import {signal} from '@angular/core';
const part: AnswerUiPart = {type:'answer-ui',key:'0:0',index:0,position:1,epoch:0,source:'',phase:'streaming'};
export function Block() { const answer = useAnswerUiPart(part, {workers, onEvent: (e: ReactEvent) => observe(e)}); answer.retry(); return answer.status === 'ready' ? answer.frame?.revision : null; }
export function inject(): AnswerUiSignals { return Math.random() ? injectAnswerUiPart(signal(part)) : injectAnswerUiPart(part, {compact: true, workers, onEvent: (e: AngularEvent) => observe(e)}); }
// The tracker factory passes through with its own type, and this package
// needs no content package installed to say so.
const tracker = () => ({update: (text: string) => [text]});
export const eager: {readonly parts?: typeof tracker} = answerUi({accepts: () => true, parts: tracker});
export const lazy: {readonly parts?: () => never} = answerUi({accepts: () => true});
// @ts-expect-error A part is required. Pass a source to useAnswerUi instead.
useAnswerUiPart(null);`
  );
  await writeFile(
    resolve(cwd, 'rooms.mts'),
    guide
      .split('## Reactive resources and commands\n')[1]
      .split('```ts\n')[1]
      .split('```')[0]
  );
  // The guide's chat examples use the other Threadplane packages. Take those
  // from the workspace, and this one from the installed tarball.
  const { config: base } = ts.readConfigFile(
    '../../tsconfig.base.json',
    ts.sys.readFile
  );
  // Chat's source imports this package too, so its entries need a path of
  // their own: from there the name leads to the workspace's source.
  const paths = {
    ...Object.fromEntries(
      Object.entries(base.compilerOptions.paths as Record<string, string[]>)
        .filter(([name]) => !name.startsWith('@threadplane/answer-ui'))
        .map(([name, files]) => [
          name,
          files.map((file) => resolve('../..', file)),
        ])
    ),
    ...Object.fromEntries(
      Object.entries(manifest.exports as Record<string, { types?: string }>)
        .filter(([, { types }]) => types)
        .map(([entry, { types }]) => [
          '@threadplane/answer-ui' + entry.slice(1),
          [resolve(cwd, 'node_modules/@threadplane/answer-ui', String(types))],
        ])
    ),
  };
  const strict = {
    strict: true,
    noEmit: true,
    module: 'esnext',
    moduleResolution: 'bundler',
    target: 'es2022',
    lib: ['es2022', 'dom', 'dom.iterable'],
    paths,
  };
  await writeFile(
    resolve(cwd, 'tsconfig.react.json'),
    JSON.stringify({
      compilerOptions: {
        ...strict,
        jsx: 'react-jsx',
        types: ['react', 'react-dom'],
      },
      include: ['react-guide'],
    })
  );
  await writeFile(
    resolve(cwd, 'tsconfig.angular.json'),
    JSON.stringify({
      compilerOptions: { ...strict, experimentalDecorators: true, types: [] },
      angularCompilerOptions: {
        strictTemplates: true,
        // Advice about the workspace's own templates.
        extendedDiagnostics: { defaultCategory: 'suppress' },
      },
      include: ['angular-guide'],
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
    ]);
    run(process.execPath, [
      resolve('../../node_modules/typescript/bin/tsc'),
      '-p',
      'tsconfig.react.json',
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
    ['react', 'answerUi'],
    ['angular', 'answerUi'],
  ]) {
    const entry = 'register-' + framework + '.mjs';
    await writeFile(
      resolve(cwd, entry),
      `import {${register}} from '@threadplane/answer-ui/${framework}/chat';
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
      text.get(resolve(cwd, name))?.includes('tp-answer-ui-view');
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
  // A renderer of your own needs a few small functions, not the runtime.
  for (const framework of ['react', 'angular']) {
    const result = await bundle({
      absWorkingDir: cwd,
      stdin: {
        contents: `import {viewChange, viewText} from '@threadplane/answer-ui/${framework}';
export const edits = [viewChange(0, 1), viewText(0, 'a')];`,
        resolveDir: cwd,
      },
      bundle: true,
      format: 'esm',
      write: false,
      metafile: true,
      logLevel: 'silent',
      external: ['@angular/*', 'react', 'react-dom', 'rxjs', 'rxjs/*'],
    });
    assert.deepEqual(
      Object.values(result.metafile.outputs).flatMap(({ inputs }) =>
        Object.entries(inputs).flatMap(([name, { bytesInOutput }]) =>
          bytesInOutput && name !== '<stdin>'
            ? [name.replace(/.*\/answer-ui\//, '')]
            : []
        )
      ),
      ['view/codes.js', 'view-input.js'],
      framework + ': an input encoder brings more than itself'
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
      "export * from '@threadplane/answer-ui';"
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
