// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { compileAnswerUi } from '../compiler-api';
import { createFrameDelivery } from '../delivery';
import {
  mergeUpdate,
  type Frame,
  type Rejection,
  type Update,
} from '../protocol';
import { createRuntime } from '../runtime';
import { createAnswerUiView } from './dom';

// A person picks up a shape at random moments, on its way or at rest, while
// the page draws and the worker answers at others, over the real compiler,
// guest, queue and view.
const engine = await createRuntime();
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function random(seed: number) {
  let h = seed * 2654435761;
  return (n: number) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) % n;
  };
}
/** `undone` says which places the answer refuses. */
function desk(change: string, undone: string) {
  const guest = engine.open();
  const programs =
    compileAnswerUi(`:::jsx\nfunction Answer() {\nconst [x, setX] = useState(40); const [t, setT] = useState(0)
useEffect(() => clock.every(100, () => setT((n) => n + 1)), [])
return <stack>\n<button onPress={() => setX(x > 150 ? 40 : 240)}>Go</button>
<svg width={300} height={100} label="Board"><circle cx={(t * 5) % 300} cy={5} r={4} fill="ink" /><line x1={0} y1={90} x2={x} y2={50} stroke="ink" /><circle cx={x} cy={50} r={9} label="Ball" dragX={[10, 290]} onDrag={(a) => setX(${change})} /><text x={x} y={90}>Name</text><circle cx={9} cy={${undone} ? 99999 : 9} r={2} fill="ink" /></svg>\n</stack>\n}\n:::`);
  const first = programs.map((p) => guest.install(p)).at(-1);
  if (!first) throw Error('No frame');
  let accepted: Frame = first;
  let latest: Frame = first;
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  // As the bindings: the page draws the last frame there is.
  const draw = () =>
    view.render(latest, (n, code) => {
      delivery.enqueue(n, code);
      return latest;
    });
  const delivery = createFrameDelivery((frame) => (latest = frame));
  delivery.publish(accepted);
  draw();
  const drawing = host.querySelector('svg') as Element;
  const surface = drawing.closest('.primitive-view') as HTMLElement;
  Object.assign(surface, {
    setPointerCapture: () => undefined,
    hasPointerCapture: () => false,
  });
  Object.assign(drawing, {
    getScreenCTM: () => ({ inverse: () => ({ a: 1, d: 1 }) }),
  });
  const ball = surface.querySelector('[data-drag]') as Element;
  let running: (() => void) | undefined;
  let due = 0;
  const take = (reply: unknown, edit: boolean) => {
    const answer = reply as Update | Rejection;
    if (!('type' in answer)) accepted = mergeUpdate(accepted, answer);
    else if (edit) delivery.reject(answer);
    accepted = delivery.reconcile(accepted, true);
    delivery.publish(accepted);
  };
  return {
    draw,
    go: () => host.querySelector('button')?.click(),
    fire: (type: string, clientX = 0) =>
      (type === 'pointerdown' ? ball : surface).dispatchEvent(
        Object.assign(new Event(type, { bubbles: true }), {
          pointerId: 1,
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX,
          clientY: 50,
        })
      ),
    tick: () => void due++,
    /** One step of the worker, with edits before clocks. */
    work() {
      if (running) {
        running();
        return void (running = undefined);
      }
      const edit = delivery.take();
      if (edit)
        running = () =>
          take(guest.inputMessage(programs.length, ...edit), true);
      else if (due) {
        due = 0;
        running = () => take(guest.tick(programs.length, guest.clocks()[0].id), false);
      }
    },
    /** Where the ball, its rod and its name are drawn. */
    drawn: () => [
      Number(ball.getAttribute('cx')),
      Number(surface.querySelector('line')?.getAttribute('x2')),
      Number(surface.querySelector('text')?.getAttribute('x')),
    ],
    said() {
      const node = accepted.nodes.find((n) => n.type === 'view' && n.items.length > 4);
      return node?.type === 'view' ? node.items.find((p) => p.drag)?.cx : undefined;
    },
    close() {
      view.destroy();
      host.remove();
      guest.dispose();
    },
  };
}

test.each([
  ['where it is put', 'a', 'false'],
  ['where it is put or back', 'a', 'x > 200 && x < 240'],
  ['to the nearest stop', 'Math.round(a / 60) * 60', 'false'],
  ['nowhere', 'x', 'false'],
])('whatever the timing, a shape that goes %s stays in the hand and ends where the answer has it', (goes, change, undone) => {
  let onTheWay = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const next = random(seed);
    const d = desk(change, undone);
    /** Things take their time, in any order. */
    const wait = (steps: number, look: () => void) => {
      while (steps--) {
        [d.work, d.work, d.draw, d.tick, () => vi.advanceTimersByTime(16)][next(5)]();
        look();
      }
    };
    for (let round = 0; round < 4; round++) {
      if (next(4)) d.go();
      wait(next(30), () => undefined);
      const [from] = d.drawn();
      if (from % 1) onTheWay++;
      const places = new Set([from]);
      const look = () => {
        const [ball, rod, name] = d.drawn();
        expect([rod, name], `seed ${seed}`).toEqual([ball, ball]);
        // In the hand, or where it was put.
        if (goes === 'where it is put')
          expect([...places], `seed ${seed}`).toContain(ball);
      };
      d.fire('pointerdown', 100);
      wait(next(20), look);
      for (let i = next(12); i > 0; i--) {
        const by = next(120) - 60;
        d.fire('pointermove', 100 + by);
        places.add(Math.min(290, Math.max(10, Math.round(from + by))));
        wait(next(8), look);
      }
      d.fire(next(2) ? 'pointerup' : 'pointercancel', 100);
      if (next(2)) continue;
      for (let i = 0; i < 40; i++) {
        d.work();
        d.draw();
        vi.advanceTimersByTime(16);
      }
      expect(d.drawn(), `seed ${seed}`).toEqual([d.said(), d.said(), d.said()]);
    }
    d.close();
  }
  expect(onTheWay).toBeGreaterThan(20);
}, 30_000);
