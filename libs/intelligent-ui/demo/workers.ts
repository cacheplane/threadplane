import { startAnswer, type Phase } from '../src/client';
import { createWorkerPool } from '../src/pool';
import type { Program } from '../src/protocol';
import type { WasmMode } from '../src/wasm';
import { mount } from './react';

declare const __RECORDINGS__: { studio: { programs: Program[] } };
const params = new URLSearchParams(location.search);
const counts = [1, 5, 20];
const count = counts.find((n) => String(n) === params.get('count')) ?? 5;
const keepAlive = params.get('policy') === 'always';
const modes: WasmMode[] = ['inline', 'local', 'shared', 'compact'];
const mode = modes.find((value) => value === params.get('wasm')) ?? 'shared';
const pooled = params.get('pool') === '2';
const back = document.querySelector<HTMLAnchorElement>('header a');
if (back) {
  const destination = new URL(back.href);
  if (mode === 'compact') destination.searchParams.set('wasm', mode);
  if (pooled) destination.searchParams.set('pool', '2');
  back.href = destination.href;
}
const [sizes, policies, engines, ownership] = document.querySelectorAll('nav');
function link(
  parent: Element,
  n: number,
  always: boolean,
  label: string,
  engine: WasmMode = mode,
  shareWorkers = pooled
) {
  const a = document.createElement('a');
  a.href = `?count=${n}&policy=${always ? 'always' : 'managed'}&wasm=${engine}`;
  a.textContent = label;
  if (shareWorkers) a.href += '&pool=2';
  if (
    n === count &&
    always === keepAlive &&
    engine === mode &&
    shareWorkers === pooled
  )
    a.setAttribute('aria-current', 'page');
  parent.append(a);
}
for (const n of counts)
  link(sizes, n, keepAlive, n === 1 ? '1 order' : n + ' orders');
link(policies, count, false, 'Suspend offscreen');
link(policies, count, true, 'Keep alive');
link(engines, count, keepAlive, 'Inline', 'inline');
link(engines, count, keepAlive, 'Per worker', 'local');
link(engines, count, keepAlive, 'Shared 16 MiB', 'shared');
link(engines, count, keepAlive, 'Shared 8 MiB', 'compact');
link(ownership, count, keepAlive, 'Dedicated', mode, false);
link(ownership, count, keepAlive, 'Pool of 2', mode, true);

const running = new Set<Element>();
const orders = document.querySelector('main');
const total = document.getElementById('workers');
if (!orders || !total) throw Error('Missing worker lab');
let physical = 0;
const updateTotal = () => {
  const workers = pooled ? physical : running.size;
  total.dataset.workers = String(workers);
  total.textContent = pooled
    ? `${workers} ${workers === 1 ? 'worker' : 'workers'} · ${
        running.size
      } active`
    : `${workers} / ${count} workers running`;
};
const pool = pooled
  ? createWorkerPool({
      mode,
      onSize(size) {
        physical = size;
        updateTotal();
      },
    })
  : undefined;
const sessions: ReturnType<typeof startAnswer>[] = [];
for (let i = 1; i <= count; i++) {
  const card = document.createElement('section');
  card.id = 'order-' + i;
  card.className = 'recipe';
  card.innerHTML = `<div class="bar"><span class="tag">Print studio</span><span></span></div><h2>Order ${i}</h2><small>Waiting for visibility</small><answer-view></answer-view>`;
  const badge = card.querySelector('.bar span:last-child');
  if (!badge) throw Error('Missing badge');
  orders.append(card);
  let started = 0;
  const onPhase = (phase: Phase) => {
    if (phase === 'starting' || phase === 'restoring')
      started = performance.now();
    if (
      phase === 'active' &&
      (card.dataset.phase === 'starting' || card.dataset.phase === 'restoring')
    ) {
      const elapsed = performance.now() - started;
      const first = card.dataset.phase === 'starting';
      card.dataset[first ? 'startup' : 'restore'] = String(elapsed);
      const summary = card.querySelector('small');
      if (summary)
        summary.textContent =
          (card.dataset.wasm === mode ? '' : 'Inline fallback · ') +
          (first ? 'Started' : 'Restored') +
          ' in ' +
          elapsed.toFixed(1) +
          ' ms · ' +
          card.dataset.mib +
          (pooled ? ' MiB per worker' : ' MiB linear memory');
    }
    card.dataset.phase = phase;
    badge.textContent = phase;
    if (phase === 'idle' || phase === 'suspended' || phase === 'disposed')
      running.delete(card);
    else running.add(card);
    updateTotal();
  };
  onPhase('idle');
  const render = mount(
    (index, value) => session.input(index, value),
    card.querySelector('answer-view')
  );
  const session = startAnswer(
    (frame) => {
      card.dataset.revision = String(frame.revision);
      render(frame);
    },
    () => {
      badge.textContent = 'Unavailable';
      const view = card.querySelector<HTMLElement>('answer-view');
      if (view) view.inert = true;
      const summary = card.querySelector('small');
      if (summary)
        summary.textContent =
          'This calculator has stopped. Its last result is read-only.';
    },
    {
      target: card,
      pool,
      keepAlive,
      onPhase,
      mode,
      onMemory(bytes) {
        const mib = String(bytes / 1048576);
        if (card.dataset.mib !== mib) card.dataset.mib = mib;
      },
      onMode(actual) {
        card.dataset.wasm = actual;
        if (actual !== mode) card.dataset.fallback = 'true';
      },
    }
  );
  sessions.push(session);
  for (const program of __RECORDINGS__.studio.programs)
    session.install(program);
}
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  for (const session of sessions) session.dispose();
  pool?.dispose();
});
