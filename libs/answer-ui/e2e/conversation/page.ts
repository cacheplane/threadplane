import { createMarkdown } from '@threadplane/content/markdown';
import { createMessageParts } from '@threadplane/content/message-parts';
import type { AnswerUiPart } from '../../src/api';
import type { AnswerUiBindingOptions, WorkerPolicy } from '../../src/binding';

export const labels = {
  incomplete: 'Incomplete',
  unavailable: 'Unavailable',
  retry: 'Retry',
};
const events = { disposed: 0, started: 0, frames: 0, errors: [] as string[] };
let restoring = 0;
export const options: AnswerUiBindingOptions = {
  workers: location.hash.slice(1) as WorkerPolicy,
  onEvent(event) {
    if (event.type === 'start') events.started++;
    if (event.type === 'first-frame') events.frames++;
    if (event.type === 'restoring') restoring++;
    if (event.type === 'disposed') events.disposed++;
    if (event.type === 'error') events.errors.push(event.code);
  },
};

// Project complete assistant messages with the same tracker chat uses.
export interface Turn {
  id: string;
  prompt: string;
  part?: AnswerUiPart;
}
function project(id: string, content: string, prompt: string): Turn {
  const delivery = {
    generation: id,
    phase: 'complete',
    outcome: 'success',
  } as const;
  const markdown = createMarkdown({ ...delivery, content });
  try {
    const parts = createMessageParts().update(
      markdown.getSnapshot(),
      { id, content, role: 'assistant', delivery },
      true
    );
    if (parts.length !== 1) throw Error('Unexpected transcript parts');
    const [part] = parts;
    if (part.type === 'markdown')
      return { id, prompt: part.markdown.document.content };
    if (part.type !== 'answer-ui' || part.phase !== 'complete')
      throw Error('Missing complete block');
    return { id, prompt, part };
  } finally {
    markdown.dispose();
  }
}
// Vary the quote so a response from the wrong guest fails the check.
function quote(index: number) {
  const rate = index + 2;
  const source = `function Answer() {
  const [copies, setCopies] = useState(30)
  const [designs, setDesigns] = useState(1)
  const [ticks, setTicks] = useState(0)
  useEffect(() => {
    if (designs === 5) return clock.every(100, () => setTicks(t => t + 1))
  }, [designs])
  const print = copies * ${rate}
  const setup = designs * 15
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} value={copies} onChange={setCopies} />
      <input type="range" label="Designs" min={1} max={5} value={designs} onChange={setDesigns} />
      <metric label="Order total" value={"$" + (print + setup)} />
      <chart kind="line" label="Costs" labels={["Printing", "Setup"]} values={[print, setup]} unit="USD" />
      <text>{"Ticks " + ticks}</text>
    </stack>
  )
}`;
  return project(
    String(index),
    '```answer-ui-v1\n' + source + '\n```',
    `What would the order cost at $${rate} a copy?`
  );
}

// Wait for the renderer in the page's own clock domain.
function until(root: Element, ready: () => boolean, reason: string) {
  return new Promise<number>((resolve, reject) => {
    const observer = new MutationObserver(check);
    const timeout = setTimeout(() => {
      observer.disconnect();
      reject(Error(reason + ' ' + events.errors.join(', ')));
    }, 30_000);
    function check() {
      if (!ready()) return;
      observer.disconnect();
      clearTimeout(timeout);
      resolve(performance.now());
    }
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    check();
  });
}

const sliders = (row: Element) =>
  row.querySelectorAll<HTMLInputElement>('input[type=range]:enabled');
const total = (row: Element) => row.querySelector('.metric b')?.textContent;
const price = (index: number, copies: number, designs: number) =>
  '$' + ((index + 2) * copies + 15 * designs);

async function change(
  row: Element,
  field: number,
  value: number,
  expected: string,
  returning = false,
  paint = false
) {
  const slider = sliders(row)[field];
  if (!slider || total(row) === expected)
    throw Error('Missing control or unchanged total');
  // A native slider can move synchronously. Only the new total proves
  // the guest responded and the renderer committed its reply.
  const end = until(row, () => total(row) === expected, 'Expected ' + expected);
  const start = performance.now();
  if (returning) row.scrollIntoView();
  slider.valueAsNumber = value;
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  const domMs = (await end) - start;
  if (paint) {
    // The first callback is before paint. Wait until the next rendering
    // opportunity as a conservative proxy for presentation of the new total.
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error('No paint opportunity')),
        5000
      );
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          clearTimeout(timeout);
          resolve();
        })
      );
    });
  }
  return { domMs, paintMs: performance.now() - start };
}

export function host() {
  const main = document.querySelector('main');
  if (!main) throw Error('Missing transcript host');
  return main;
}

// Watch the isolated page's own callbacks, including clocks scheduled by the
// guest. Never cancel any callback on behalf of the renderer.
function trackCallbacks() {
  const frames = new Set<number>();
  const intervals = new Set<number>();
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (run) => {
    const id = request((time) => {
      frames.delete(id);
      run(time);
    });
    frames.add(id);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
    cancel(id);
  };
  window.setInterval = new Proxy(window.setInterval, {
    apply(target, receiver, args) {
      const id = Reflect.apply(target, receiver, args);
      intervals.add(id);
      return id;
    },
  });
  window.clearInterval = new Proxy(window.clearInterval, {
    apply(target, receiver, args) {
      intervals.delete(args[0]);
      return Reflect.apply(target, receiver, args);
    },
  });
  return () => ({ intervals: intervals.size, frames: frames.size });
}

function conversation(render: (turns: Turn[]) => void, dispose: () => void) {
  const main = host();
  const callbacks = trackCallbacks();
  return {
    events,
    callbacks,
    markdown() {
      render([project('prose', 'Printing costs $2 a copy.', '')]);
    },
    async load(count: number) {
      const first = until(
        main,
        () => {
          const row = main.querySelector('article');
          return !!row && sliders(row).length > 0;
        },
        'No first control'
      );
      const start = performance.now();
      render(Array.from({ length: count }, (_, index) => quote(index)));
      return (await first) - start;
    },
    async visit() {
      const rows = main.querySelectorAll('article');
      for (const [index, row] of rows.entries()) {
        row.scrollIntoView();
        const expected = price(index, 30, 1);
        await until(row, () => total(row) === expected, 'No quote ' + index);
        await change(row, 1, 2, price(index, 30, 2));
      }
    },
    async returnEdit(index: number) {
      const row = main.querySelector('article');
      // Changing the other control proves the guest kept the earlier edit.
      const copies = 31 + index;
      if (!row || total(row) !== price(0, copies - 1, 2))
        throw Error('Lost edit');
      const before = restoring;
      const result = await change(
        row,
        0,
        copies,
        price(0, copies, 2),
        true,
        true
      );
      if (restoring - before !== Number(options.workers !== 'always'))
        throw Error('Unexpected number of restored guests');
      return result;
    },
    async edit() {
      const row = main.querySelector('article');
      if (!row) throw Error('No first row');
      const samples = [];
      for (let i = 0; i < 40; i++) {
        const copies = 51 + i;
        samples.push(
          await change(row, 0, copies, price(0, copies, 2), false, true)
        );
      }
      return samples;
    },
    async teardown(unmount: boolean) {
      const row = main.querySelector('article');
      if (!row) throw Error('No first row');
      // Prove the clock is ticking before disposing during a line animation.
      await change(row, 1, 5, price(0, sliders(row)[0].valueAsNumber, 5));
      await until(
        row,
        () => /Ticks [1-9]/.test(row.textContent ?? ''),
        'Clock did not tick'
      );
      await change(row, 0, 65, price(0, 65, 5));
      const active = callbacks();
      if (!active.intervals || !active.frames)
        throw Error('Expected clock and motion');
      if (unmount) dispose();
      else render([]);
    },
  };
}

declare global {
  interface Window {
    conversation: ReturnType<typeof conversation>;
  }
}

export function benchmark(
  render: (turns: Turn[]) => void,
  dispose: () => void
) {
  window.conversation = conversation(render, dispose);
}
