// Transcript-level cost of Answer UI in the two stock chats:
// `nx run answer-ui:profile-transcript`.
//
// It drives the built example apps (dist/examples/chat/react and
// dist/examples/chat/angular) in Chromium against the real Python graph,
// with the model replaced by aimock replay of the recorded answers in
// examples/chat/angular/e2e/fixtures/generative-ui.json. No request leaves
// the machine and no model is called.
//
//   tsx e2e/transcript.ts [--app react|angular] [--counts 1,5,20] [--control]
//                         [--out file.json] [--skip-isolation] [--skip-markdown]
//                         [--first-frame [--trials 3] [--network kbpsxms]]
//                         [--dist directory]
//
// `--first-frame` measures only how long a block takes from the token that
// opens its fence to its first usable frame, for the first two blocks of a
// new page; `--network 4000x150` gives the page's requests that download
// rate and that latency. `--dist` reads the built apps from `<directory>/react` and
// `<directory>/angular` instead of dist/examples/chat.
//
// Build first: `nx build examples-chat-react` and
// `nx build examples-chat-angular --configuration=production`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium, type Browser, type CDPSession, type Page } from 'playwright';

type App = 'react' | 'angular';
const repo = resolve(import.meta.dirname, '../../..');
const PORT = 4351;
const LANGGRAPH_PORT = 5351;
const AIMOCK_PORT = 5352;
const BASE = `http://127.0.0.1:${PORT}`;

const SIMULATOR = 'What happens to my Denver connection if UA 328 leaves late?';
// Replayed 12 characters at a time, 60 ms apart: two blocks and a long tail.
const SLOW =
  'Take your time with two road trip calculators: fuel cost, then drive time.';
// One working block and one the compiler rejects.
const BROKEN = 'Show the road trip fuel calculator with the tip splitter.';
// No Answer UI block: an A2UI surface and a JSON Render dashboard.
const FORM = 'Show me a flight alert form for UA 328.';
const DASHBOARD = "Show me an operations dashboard for today's departures.";
const UNAVAILABLE = 'This interactive block is unavailable.';

function arg(name: string): string | undefined {
  const at = process.argv.indexOf('--' + name);
  return at < 0 ? undefined : process.argv[at + 1];
}
const apps = (arg('app') ? [arg('app')] : ['react', 'angular']) as App[];
const counts = (arg('counts') ?? '1,5,20').split(',').map(Number);
const dist = resolve(arg('dist') ?? resolve(repo, 'dist/examples/chat'));

// Reads a copy of the run's event stream as the page receives it and notes
// when the answer's text first holds each opening fence of the block
// language, and when each block first shows a frame.
const FIRST_FRAME = `(() => {
  const marks = (window.__tpFirst = { sent: 0, fences: [], shells: [], frames: [], end: 0 });
  const FENCE = '\`\`\`answer-ui-v1';
  const texts = new Map();
  function note() {
    let longest = '';
    for (const text of texts.values()) if (text.length > longest.length) longest = text;
    let at = -1, seen = 0;
    while ((at = longest.indexOf(FENCE, at + 1)) !== -1) seen++;
    while (marks.fences.length < seen) marks.fences.push(performance.now());
  }
  function read(value) {
    // A message chunk: [chunk, metadata]. Content is a string or text blocks.
    const chunk = Array.isArray(value) ? value[0] : value;
    if (!chunk || typeof chunk !== 'object' || !/ai/i.test(String(chunk.type))) return;
    const content = chunk.content;
    const piece = typeof content === 'string' ? content
      : Array.isArray(content) ? content.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('')
      : '';
    const id = String(chunk.id);
    texts.set(id, (texts.get(id) ?? '') + piece);
    note();
  }
  const native = window.fetch;
  window.fetch = async (...args) => {
    const response = await native(...args);
    const url = String(args[0] && args[0].url ? args[0].url : args[0]);
    if (!/\\/runs\\/stream/.test(url) || !response.body) return response;
    marks.sent ||= performance.now();
    const [page, copy] = response.body.tee();
    (async () => {
      const reader = copy.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\\r/g, '');
        let cut;
        while ((cut = buffer.indexOf('\\n\\n')) !== -1) {
          const event = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          if (!/^event: messages/m.test(event)) continue;
          const data = event.split('\\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\\n');
          try { read(JSON.parse(data)); } catch {}
        }
      }
      marks.end = performance.now();
    })();
    return new Response(page, { status: response.status, statusText: response.statusText, headers: response.headers });
  };
  const look = () => {
    const blocks = document.querySelectorAll('.tp-answer-ui');
    for (let i = 0; i < blocks.length; i++) {
      if (marks.shells[i] === undefined) marks.shells[i] = performance.now();
      if (marks.frames[i] === undefined && blocks[i].querySelector('.tp-answer-ui-view')?.firstElementChild)
        marks.frames[i] = performance.now();
    }
  };
  const watch = () => new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true });
  if (document.documentElement) watch(); else document.addEventListener('readystatechange', watch, { once: true });
})()`;

// Counts every worker the page creates and every message to or from one. One of
// them is empty: it asks whether the page runs workers made from text.
const INSTRUMENT = `(() => {
  const stats = (window.__tp = { created: 0, terminated: 0, toWorker: 0, fromWorker: 0, ports: 0, mutations: 0, long: 0, longMs: 0 });
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(...a) { super(...a); stats.created++; this.addEventListener('message', () => stats.fromWorker++); }
    postMessage(...a) { stats.toWorker++; return super.postMessage(...a); }
    terminate() { stats.terminated++; return super.terminate(); }
  };
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (...a) { stats.ports++; return post.apply(this, a); };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) { stats.long++; stats.longMs += entry.duration; }
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  const watch = () => new MutationObserver(() => stats.mutations++).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  if (document.documentElement) watch(); else document.addEventListener('readystatechange', watch, { once: true });
})()`;
interface PageStats {
  created: number;
  terminated: number;
  toWorker: number;
  fromWorker: number;
  ports: number;
  mutations: number;
  long: number;
  longMs: number;
}
const pageStats = (page: Page) =>
  page.evaluate(() => ({ ...(window as unknown as { __tp: PageStats }).__tp }));

async function metrics(cdp: CDPSession) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const get = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  return {
    task: get('TaskDuration') * 1000,
    script: get('ScriptDuration') * 1000,
    layout: get('LayoutDuration') * 1000,
    style: get('RecalcStyleDuration') * 1000,
    heap: get('JSHeapUsedSize'),
  };
}
type Metrics = Awaited<ReturnType<typeof metrics>>;
const round = (n: number, digits = 1) => Number(n.toFixed(digits));
const delta = (a: Metrics, b: Metrics) => ({
  taskMs: round(b.task - a.task),
  scriptMs: round(b.script - a.script),
  layoutMs: round(b.layout - a.layout),
  styleMs: round(b.style - a.style),
});

// One CDP round trip to a worker, as e2e/atoms.ts does it.
async function workerSessions(browser: CDPSession) {
  const { targetInfos } = await browser.send('Target.getTargets');
  const workers = targetInfos.filter((t) => t.type === 'worker');
  const sessions = [];
  for (const { targetId, url } of workers) {
    const { sessionId } = await browser.send('Target.attachToTarget', {
      targetId,
      flatten: false,
    });
    let id = 0;
    const send = <T>(method: string, params: object = {}) => {
      const request = ++id;
      return new Promise<T>((ok, fail) => {
        const timer = setTimeout(() => fail(Error('Worker CDP timeout: ' + method)), 30000);
        function receive(event: { sessionId: string; message: string }) {
          if (event.sessionId !== sessionId) return;
          const data = JSON.parse(event.message);
          if (data.id !== request) return;
          clearTimeout(timer);
          browser.off('Target.receivedMessageFromTarget', receive);
          if (data.error) fail(Error(data.error.message));
          else ok(data.result);
        }
        browser.on('Target.receivedMessageFromTarget', receive);
        browser
          .send('Target.sendMessageToTarget', {
            sessionId,
            message: JSON.stringify({ id: request, method, params }),
          })
          .catch(fail);
      });
    };
    sessions.push({
      url,
      send,
      detach: () => browser.send('Target.detachFromTarget', { sessionId }),
    });
  }
  return sessions;
}

interface CpuProfile {
  nodes: { id: number; callFrame: { functionName: string } }[];
  samples?: number[];
  timeDeltas?: number[];
}
const NOT_WORK = new Set(['(idle)', '(program)', '(root)', '(garbage collector)']);
function activeMs(profile: CpuProfile) {
  const names = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName]));
  let micros = 0;
  (profile.samples ?? []).forEach((id, i) => {
    if (!NOT_WORK.has(names.get(id) ?? '')) micros += profile.timeDeltas?.[i] ?? 0;
  });
  return micros / 1000;
}

// Worker heaps after a collection, and what the workers execute while idle.
async function workerHeapAndIdle(browser: CDPSession, idleMs: number) {
  const sessions = await workerSessions(browser);
  try {
    let heapBytes = 0;
    for (const s of sessions) {
      await s.send('HeapProfiler.collectGarbage');
      heapBytes += (await s.send<{ usedSize: number }>('Runtime.getHeapUsage')).usedSize;
      await s.send('Profiler.enable');
      await s.send('Profiler.start');
    }
    await new Promise((r) => setTimeout(r, idleMs));
    let idleActiveMs = 0;
    for (const s of sessions) {
      try {
        const { profile } = await s.send<{ profile: CpuProfile }>('Profiler.stop');
        idleActiveMs += activeMs(profile);
      } catch {
        // A pooled worker retires after ten idle seconds, inside this window.
      }
    }
    return { workers: sessions.length, heapBytes, idleActiveMs };
  } finally {
    for (const s of sessions) await s.detach().catch(() => undefined);
  }
}

async function rendererMiB(browser: CDPSession) {
  const { processInfo } = await browser.send('SystemInfo.getProcessInfo');
  const ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
  const rss = execFileSync('ps', ['-o', 'rss=', '-p', ids.join(',')], { encoding: 'utf8' })
    .trim()
    .split(/\s+/)
    .map(Number);
  return rss.reduce((a, b) => a + b, 0) / 1024;
}

// The two apps name their composer differently; the transcript is the same.
const ui = {
  react: {
    path: '/',
    json: 'JSON Render',
    input: (page: Page) => page.getByRole('textbox', { name: 'Message' }),
    send: (page: Page) => page.getByRole('button', { name: 'Send', exact: true }),
    stop: (page: Page) => page.getByRole('button', { name: 'Stop', exact: true }),
    async choose(page: Page, mode: string) {
      const trigger = page
        .getByRole('group', { name: 'Generative UI format' })
        .getByRole('button');
      await trigger.click();
      await page.getByRole('option', { name: mode, exact: true }).click();
    },
  },
  angular: {
    path: '/embed',
    json: 'json-render',
    input: (page: Page) =>
      page.getByRole('textbox', { name: /type a message|message|prompt/i }),
    send: (page: Page) => page.getByRole('button', { name: 'Send message' }),
    stop: (page: Page) => page.getByRole('button', { name: 'Stop generating' }),
    async choose(page: Page, mode: string) {
      await page
        .locator('.demo-shell__field[data-field="genui"]')
        .locator('chat-select .chat-select__trigger')
        .click();
      const menu = page.locator('.chat-overlay-container .chat-select__menu');
      await menu.waitFor({ state: 'visible' });
      await menu
        .locator('.chat-select__option')
        .filter({ hasText: new RegExp('^\\s*' + mode + '\\s*$') })
        .click();
      await menu.waitFor({ state: 'hidden' });
    },
  },
} as const;

async function turn(page: Page, app: App, text: string, timeout = 90000) {
  const { input, send, stop } = ui[app];
  await input(page).fill(text);
  await send(page).click();
  await stop(page).waitFor({ state: 'visible', timeout: 15000 }).catch(() => undefined);
  await stop(page).waitFor({ state: 'detached', timeout });
  await send(page).waitFor({ state: 'visible', timeout });
}
const blocks = (page: Page) => page.locator('.tp-answer-ui').count();
async function waitSliders(page: Page, expected: number, timeout = 30000) {
  await page.waitForFunction(
    (n) => document.querySelectorAll('.tp-answer-ui input[type=range]').length >= n,
    expected,
    { timeout }
  );
}

async function open(browser: Browser, app: App, script?: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(INSTRUMENT);
  if (script) await page.addInitScript(script);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.request.post(BASE + '/__reset');
  await page.goto(BASE + ui[app].path);
  await ui[app].input(page).waitFor({ timeout: 30000 });
  return { context, page, cdp, errors, requests };
}

async function runs(page: Page) {
  const requests: { path: string; method: string }[] = await (
    await page.request.get(BASE + '/__requests')
  ).json();
  return requests.filter((r) => r.method === 'POST' && /\/runs(\/|$)/.test(r.path)).length;
}

async function suspension(page: Page) {
  const block = page.locator('.tp-answer-ui').first();
  const slider = block.locator('input[type=range]').first();
  await slider.scrollIntoViewIfNeeded();
  await page.waitForFunction(
    (el) => !(el as HTMLInputElement).disabled,
    await slider.elementHandle()
  );
  const authored = await slider.inputValue();
  const authoredText = await block.innerText();
  await slider.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    ([el, was]) => (el as HTMLElement).innerText !== was,
    [await block.elementHandle(), authoredText] as const
  );
  const edited = await slider.inputValue();
  const editedText = await block.innerText();
  assert.notEqual(edited, authored);
  const workersShown = page.workers().length;
  await page.locator('.tp-answer-ui').last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const workersAway = page.workers().length;
  const created = (await pageStats(page)).created;
  await slider.scrollIntoViewIfNeeded();
  await page.waitForFunction(
    (el) => !(el as HTMLInputElement).disabled,
    await slider.elementHandle()
  );
  await page.waitForTimeout(500);
  const returned = await slider.inputValue();
  assert.equal(returned, edited);
  assert.equal(await block.innerText(), editedText);
  // And it still computes: one more step changes the output again.
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    ([el, was]) => (el as HTMLElement).innerText !== was,
    [await block.elementHandle(), editedText] as const
  );
  return {
    authored,
    edited,
    returned,
    workersShown,
    workersAway,
    workersCreatedOnReturn: (await pageStats(page)).created - created,
    afterReload: '',
  };
}

// One conversation of `count` Answer UI answers. The last one streams
// slowly while the earlier ones sit idle. With `control`, the same prompts
// and the same recorded text are sent under another format preference: the
// graph does not mark those answers, so the fences stay quoted code and the
// transcript has no block. That is the cost of the transcript alone.
async function conversation(browser: Browser, app: App, count: number, control = false) {
  const drawn = control ? 'pre' : '.tp-answer-ui input[type=range]';
  const { context, page, cdp, errors } = await open(browser, app);
  const browserCdp = await browser.newBrowserCDPSession();
  try {
    await ui[app].choose(page, control ? ui[app].json : 'Answer UI');
    for (let i = 1; i < count; i++) {
      await turn(page, app, SIMULATOR);
      if (!control) await waitSliders(page, 1);
    }
    const idleBlocks = await blocks(page);
    assert.equal(idleBlocks, control ? 0 : count - 1);

    // The streaming answer: main-thread cost per event the browser received.
    await page.request.post(BASE + '/__reset');
    const beforeStats = await pageStats(page);
    const before = await metrics(cdp);
    const started = Date.now();
    await turn(page, app, SLOW, 120000);
    const streamMs = Date.now() - started;
    const after = await metrics(cdp);
    const afterStats = await pageStats(page);
    const captures: { sse: string }[] = await (
      await page.request.get(BASE + '/__captures')
    ).json();
    const events = (captures.at(-1)?.sse.match(/^event: messages/gm) ?? []).length;
    const stream = delta(before, after);
    if (!control) await waitSliders(page, 2);
    assert.equal(await blocks(page), control ? 0 : count + 1);
    assert.ok((await page.locator(drawn).count()) >= count + 1);

    // Settle, collect, then measure what is held and what still runs.
    await page.waitForTimeout(2000);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(500);
    const settled = await metrics(cdp);
    const rss = await rendererMiB(browserCdp);
    const idleStats0 = await pageStats(page);
    const idle0 = await metrics(cdp);
    const idleRequests0 = (await (await page.request.get(BASE + '/__requests')).json()).length;
    const IDLE = 10000;
    const guest = await workerHeapAndIdle(browserCdp, IDLE);
    const idle1 = await metrics(cdp);
    const idleStats1 = await pageStats(page);
    const idleRequests1 = (await (await page.request.get(BASE + '/__requests')).json()).length;
    const liveWorkers = page.workers().length;
    const phases = await page
      .locator('.tp-answer-ui [data-phase], .tp-answer-ui[data-phase]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-phase')));

    // Guest state across a suspension: edit the oldest block, leave it off
    // screen until its worker is gone, come back. Then the reload below
    // must show its authored default again.
    const restore = control ? undefined : await suspension(page);

    // Restore: reload the thread. No run, every block draws again.
    await page.request.post(BASE + '/__reset');
    await page.reload({ waitUntil: 'commit' });
    // A string: tsx names inner functions with a helper the page lacks.
    const mount: { first: number; all: number; drawn: number; composer: number } =
      await page.evaluate(`new Promise((done) => {
        let first = 0, composer = 0;
        const expected = ${count + 1};
        const limit = performance.now() + 20000;
        (function tick() {
          const now = performance.now();
          const drawn = document.querySelectorAll(${JSON.stringify(drawn)}).length;
          if (!composer && document.querySelector('textarea, [role=textbox]')) composer = now;
          if (!first && drawn) first = now;
          if (drawn >= expected) return done({ first, all: now, drawn, composer });
          if (now > limit) return done({ first, all: -1, drawn, composer });
          setTimeout(tick, 4);
        })();
      })`);
    const restoredRuns = await runs(page);
    await page.waitForTimeout(1500);
    const reloadStats = await pageStats(page);
    const reloadWorkers = page.workers().length;
    // What the restored page holds once off-screen blocks have settled.
    await page.waitForTimeout(1500);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(500);
    const reloadRss = await rendererMiB(browserCdp);
    const reloadSettledWorkers = page.workers().length;
    // And again later: a released worker's memory is not returned at once.
    await page.waitForTimeout(12000);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(500);
    const reloadRssLater = await rendererMiB(browserCdp);
    assert.deepEqual(errors, []);
    if (restore) {
      const slider = page.locator('.tp-answer-ui input[type=range]').first();
      await slider.scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (el) => !(el as HTMLInputElement).disabled,
        await slider.elementHandle()
      );
      restore.afterReload = await slider.inputValue();
      assert.equal(restore.afterReload, restore.authored);
    }
    return {
      app,
      control,
      answers: count,
      restore,
      blocks: control ? 0 : count + 1,
      idleBlocksWhileStreaming: idleBlocks,
      stream: {
        wallMs: streamMs,
        events,
        ...stream,
        taskMsPerEvent: round(stream.taskMs / Math.max(events, 1), 3),
        scriptMsPerEvent: round(stream.scriptMs / Math.max(events, 1), 3),
        domMutationBatches: afterStats.mutations - beforeStats.mutations,
        longTasks: afterStats.long - beforeStats.long,
        longTaskMs: round(afterStats.longMs - beforeStats.longMs),
        toWorker: afterStats.toWorker - beforeStats.toWorker,
        fromWorker: afterStats.fromWorker - beforeStats.fromWorker,
      },
      settled: {
        mainHeapMiB: round(settled.heap / 1048576, 2),
        workerHeapMiB: round(guest.heapBytes / 1048576, 2),
        rendererRssMiB: round(rss),
        workersAlive: liveWorkers,
        workersCreated: idleStats1.created,
        workersTerminated: idleStats1.terminated,
        phases: Object.fromEntries(
          [...new Set(phases)].map((p) => [String(p), phases.filter((x) => x === p).length])
        ),
      },
      idle: {
        windowMs: IDLE,
        main: delta(idle0, idle1),
        workerActiveMs: round(guest.idleActiveMs, 2),
        toWorker: idleStats1.toWorker - idleStats0.toWorker,
        fromWorker: idleStats1.fromWorker - idleStats0.fromWorker,
        portMessages: idleStats1.ports - idleStats0.ports,
        domMutationBatches: idleStats1.mutations - idleStats0.mutations,
        apiRequests: idleRequests1 - idleRequests0,
      },
      reload: {
        composerMs: round(mount.composer),
        firstBlockMs: round(mount.first),
        allBlocksMs: round(mount.all),
        blocksDrawn: mount.drawn,
        runsStarted: restoredRuns,
        workersAlive: reloadWorkers,
        workersCreated: reloadStats.created,
        workersAliveSettled: reloadSettledWorkers,
        rendererRssMiBSettled: round(reloadRss),
        rendererRssMiBAfter15s: round(reloadRssLater),
        toWorker: reloadStats.toWorker,
        fromWorker: reloadStats.fromWorker,
      },
    };
  } finally {
    await context.close();
  }
}

// A new page, one slowly replayed answer with two blocks: from the token
// that opens each fence to that block's first usable frame.
async function firstFrame(browser: Browser, app: App) {
  const { context, page, cdp, errors, requests } = await open(browser, app, FIRST_FRAME);
  const script = (p: string) => /\.(js|mjs|wasm)$/.test(p) && !p.startsWith('/api/');
  try {
    await ui[app].choose(page, 'Answer UI');
    const network = arg('network')?.split('x').map(Number);
    if (network) {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        downloadThroughput: (network[0] * 1000) / 8,
        uploadThroughput: (network[0] * 1000) / 8,
        latency: network[1],
      });
    }
    const before = requests.length;
    await turn(page, app, SLOW, 120000);
    await page.waitForFunction(
      () => (window as unknown as { __tpFirst: { frames: number[] } }).__tpFirst.frames.filter(Boolean).length >= 2,
      undefined,
      { timeout: 30000 }
    );
    const marks: { sent: number; fences: number[]; shells: number[]; frames: number[]; end: number } =
      await page.evaluate(() => (window as unknown as { __tpFirst: never }).__tpFirst);
    assert.equal(marks.fences.length, 2);
    assert.deepEqual(errors, []);
    return {
      app,
      runMs: round(marks.end - marks.sent),
      blocks: marks.fences.map((fence, i) => ({
        fenceAtMs: round(fence - marks.sent),
        // The placeholder: the chat has handed the block to the renderer.
        placeholderAtMs: round(marks.shells[i] - marks.sent),
        frameAtMs: round(marks.frames[i] - marks.sent),
        fenceToFrameMs: round(marks.frames[i] - fence),
      })),
      // What the page had downloaded before the turn, and what the turn added.
      initial: requests.slice(0, before).filter(script),
      loaded: requests.slice(before).filter(script),
    };
  } finally {
    await context.close();
  }
}

// Twenty blocks, one of them rejected: the other nineteen still answer.
async function isolation(browser: Browser, app: App, total = 20) {
  const { context, page, errors } = await open(browser, app);
  try {
    await ui[app].choose(page, 'Answer UI');
    // The broken answer sits in the middle of the conversation.
    const half = Math.floor((total - 2) / 2);
    for (let i = 0; i < half; i++) await turn(page, app, SIMULATOR);
    await turn(page, app, BROKEN);
    for (let i = half; i < total - 2; i++) await turn(page, app, SIMULATOR);
    await page.waitForTimeout(1000);
    const all = page.locator('.tp-answer-ui');
    const blockCount = await all.count();
    let interactive = 0;
    let rejected = 0;
    for (let i = 0; i < blockCount; i++) {
      const block = all.nth(i);
      await block.scrollIntoViewIfNeeded();
      const slider = block.locator('input[type=range]');
      if ((await slider.count()) === 0) {
        if ((await block.innerText()).includes(UNAVAILABLE)) rejected++;
        continue;
      }
      const text = await block.innerText();
      const value = await slider.inputValue();
      await slider.focus();
      await page.keyboard.press('ArrowRight');
      try {
        await page.waitForFunction(
          ({ el, text, value }) =>
            (el as HTMLElement).innerText !== text &&
            (el as HTMLElement).querySelector('input')?.value !== value,
          { el: await block.elementHandle(), text, value },
          { timeout: 5000 }
        );
        interactive++;
      } catch {
        // counted as not interactive
      }
    }
    const unavailable = await page.getByText(UNAVAILABLE).count();
    assert.deepEqual(errors, []);
    return { app, blocks: blockCount, interactive, rejected, unavailableNotices: unavailable };
  } finally {
    await context.close();
  }
}

// A transcript with no authorized block: what the page downloads.
async function markdownOnly(browser: Browser, app: App) {
  const { context, page, cdp, requests, errors } = await open(browser, app);
  const browserCdp = await browser.newBrowserCDPSession();
  try {
    const scripts = () =>
      requests.filter((p) => /\.(js|mjs|wasm)$/.test(p) && !p.startsWith('/api/'));
    const initial = scripts().slice();
    await ui[app].choose(page, 'A2UI');
    await turn(page, app, FORM);
    await ui[app].choose(page, ui[app].json);
    await turn(page, app, DASHBOARD);
    await page.waitForTimeout(1500);
    const withoutBlock = scripts().slice();
    const statsWithout = await pageStats(page);
    const workersWithout = page.workers().length;
    await cdp.send('HeapProfiler.collectGarbage');
    const heapWithout = (await metrics(cdp)).heap;
    const idle0 = await metrics(cdp);
    await page.waitForTimeout(10000);
    const idle1 = await metrics(cdp);
    const rssWithout = await rendererMiB(browserCdp);
    // Then the first authorized block, in the same page.
    await ui[app].choose(page, 'Answer UI');
    await turn(page, app, SIMULATOR);
    await waitSliders(page, 1);
    await page.waitForTimeout(1000);
    const withBlock = scripts().slice();
    const statsWith = await pageStats(page);
    assert.deepEqual(errors, []);
    return {
      app,
      initial,
      afterTwoTurnsWithoutBlock: withoutBlock.slice(initial.length),
      workersCreatedWithoutBlock: statsWithout.created,
      workersAliveWithoutBlock: workersWithout,
      mainHeapMiBWithoutBlock: round(heapWithout / 1048576, 2),
      rendererRssMiBWithoutBlock: round(rssWithout),
      idleWithoutBlock: { windowMs: 10000, main: delta(idle0, idle1) },
      afterFirstBlock: withBlock.slice(withoutBlock.length),
      workersCreatedWithBlock: statsWith.created,
    };
  } finally {
    await context.close();
  }
}

// The built app, with /api going to the real graph through the recording
// proxy the example e2e suites use.
async function serve(app: App) {
  const root = resolve(dist, app);
  assert.ok(existsSync(join(root, 'index.html')), 'Build examples-chat-' + app + ' first');
  const fixtures = mkdtempSync(join(tmpdir(), 'tp-transcript-fixtures-'));
  copyFileSync(
    resolve(repo, 'examples/chat/angular/e2e/fixtures/generative-ui.json'),
    join(fixtures, 'generative-ui.json')
  );
  const { createAimockBackend } = (await import(
    resolve(repo, 'scripts/react-cockpit/aimock-backend.mjs')
  )) as {
    createAimockBackend(options: object): { ensure(): Promise<void>; close(): Promise<void> };
  };
  const { createLanggraphProxy } = (await import(
    resolve(repo, 'scripts/react-cockpit/langgraph-proxy.mjs')
  )) as {
    createLanggraphProxy(options: object): (
      request: IncomingMessage,
      response: ServerResponse,
      pathname: string
    ) => Promise<boolean>;
  };
  const backend = createAimockBackend({
    root: repo,
    backend: {
      kind: 'aimock-langgraph',
      python: 'examples/chat/python',
      fixtures,
      langgraphPort: LANGGRAPH_PORT,
      aimockPort: AIMOCK_PORT,
    },
  });
  const proxy = createLanggraphProxy({
    upstream: `http://127.0.0.1:${LANGGRAPH_PORT}`,
    ready: () => backend.ensure(),
  });
  const types: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
  };
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (await proxy(request, response, pathname)) return;
    if (pathname.startsWith('/api/') || pathname.startsWith('/__')) {
      response.writeHead(404);
      response.end();
      return;
    }
    let file = resolve(root, decodeURIComponent(pathname.slice(1)) || 'index.html');
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(404);
      response.end();
      return;
    }
    // Application routes have no extension and get the document.
    if (!extname(file)) file = join(root, 'index.html');
    let content;
    try {
      content = readFileSync(file);
    } catch {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(content);
  });
  await new Promise<void>((ok) => server.listen(PORT, '127.0.0.1', ok));
  await backend.ensure();
  return async () => {
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    await backend.close();
    rmSync(fixtures, { recursive: true, force: true });
  };
}

const results: Record<string, unknown>[] = [];
for (const app of apps) {
  const close = await serve(app);
  const browser = await chromium.launch();
  try {
    console.log('Chromium', browser.version(), app);
    if (process.argv.includes('--first-frame')) {
      for (let trial = 0; trial < Number(arg('trials') ?? 3); trial++) {
        const row = await firstFrame(browser, app);
        results.push({ kind: 'first-frame', trial, ...row });
        console.log(JSON.stringify(row));
      }
      continue;
    }
    for (const count of counts) {
      const row = await conversation(browser, app, count);
      results.push({ kind: 'conversation', ...row });
      console.log(JSON.stringify(row));
      if (process.argv.includes('--control')) {
        const row = await conversation(browser, app, count, true);
        results.push({ kind: 'conversation', ...row });
        console.log(JSON.stringify(row));
      }
    }
    if (!process.argv.includes('--skip-isolation')) {
      const row = await isolation(browser, app);
      results.push({ kind: 'isolation', ...row });
      console.log(JSON.stringify(row));
    }
    if (!process.argv.includes('--skip-markdown')) {
      const row = await markdownOnly(browser, app);
      results.push({ kind: 'markdown-only', ...row });
      console.log(JSON.stringify(row));
    }
  } finally {
    await browser.close();
    await close();
  }
}
const out = arg('out');
if (out) writeFileSync(out, JSON.stringify(results, null, 2));
