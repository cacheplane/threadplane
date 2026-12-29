import type { AnswerUiPart } from '../../src/api';
import type { AnswerUiBindingOptions, WorkerPolicy } from '../../src/binding';

export const labels = {
  incomplete: 'Incomplete',
  unavailable: 'Unavailable',
  retry: 'Retry',
};
const events = { disposed: 0, started: 0, frames: 0, errors: [] as string[] };
export const options: AnswerUiBindingOptions = {
  workers: location.hash.slice(1) as WorkerPolicy,
  onEvent(event) {
    if (event.type === 'start') events.started++;
    if (event.type === 'first-frame') events.frames++;
    if (event.type === 'disposed') events.disposed++;
    if (event.type === 'error') events.errors.push(event.code);
  },
};

// The chat hands each renderer the same trusted, already separated message
// parts. Vary the quote so a response from the wrong guest fails the check.
export interface Turn {
  id: string;
  prompt: string;
  part: AnswerUiPart;
}
function quote(index: number): Turn {
  const rate = index + 2;
  return {
    id: String(index),
    prompt: `What would the order cost at $${rate} a copy?`,
    part: {
      type: 'answer-ui',
      index: 0,
      key: '0:0',
      epoch: 0,
      position: 0,
      phase: 'complete',
      source: `function Answer() {
  const [copies, setCopies] = useState(30)
  const [designs, setDesigns] = useState(1)
  const print = copies * ${rate}
  const setup = designs * 15
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} value={copies} onChange={setCopies} />
      <input type="range" label="Designs" min={1} max={5} value={designs} onChange={setDesigns} />
      <metric label="Order total" value={"$" + (print + setup)} />
      <chart kind="bar" label="Costs" labels={["Printing", "Setup"]} values={[print, setup]} unit="USD" />
    </stack>
  )
}`,
    },
  };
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
  returning = false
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
  return (await end) - start;
}

export function host() {
  const main = document.querySelector('main');
  if (!main) throw Error('Missing transcript host');
  return main;
}

function conversation(render: (turns: Turn[]) => void, dispose: () => void) {
  const main = host();
  return {
    events,
    async load(count: number) {
      const turns = Array.from({ length: count }, (_, index) => quote(index));
      const first = until(
        main,
        () => {
          const row = main.querySelector('article');
          return !!row && sliders(row).length > 0;
        },
        'No first control'
      );
      const start = performance.now();
      render(turns);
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
    async edit() {
      const row = main.querySelector('article');
      // Changing the other control proves the guest kept the earlier edit.
      if (!row || total(row) !== price(0, 30, 2)) throw Error('Lost edit');
      const returnMs = await change(row, 0, 31, price(0, 31, 2), true);
      const samples = [];
      for (let i = 0; i < 40; i++) {
        const copies = 32 + i;
        await new Promise(requestAnimationFrame);
        samples.push(await change(row, 0, copies, price(0, copies, 2)));
      }
      return { returnMs, samples };
    },
    clear: () => render([]),
    dispose,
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
