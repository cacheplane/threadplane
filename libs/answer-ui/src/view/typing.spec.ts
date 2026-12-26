// @vitest-environment jsdom
import { expect, test } from 'vitest';
import type { InputRejection } from '../api';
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

// A person types at random moments while the page draws and the worker answers
// at others, over the real compiler, guest, queue and field.
const engine = await createRuntime();
function random(seed: number) {
  let h = seed * 2654435761;
  return (n: number) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) % n;
  };
}
function desk(change: string, more = '', label = '"W"') {
  const guest = engine.open();
  const programs =
    compileAnswerUi(`:::jsx\nfunction Answer() {\nconst [word, setWord] = useState(""); const [list, setList] = useState([])
function add() { setList(list.concat([word])); setWord("") }
return <stack>\n<stack>{list.length % 2 > 0 && <text>Odd</text>}<input type="text" label={${label}} value={word} onChange={${change}} onEnter={add} ${more} /><text>{list.join("|")}</text></stack>\n</stack>\n}\n:::`);
  const first = programs.map((p) => guest.install(p)).at(-1);
  if (!first) throw Error('No frame');
  let accepted: Frame = first;
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const draws: (() => void)[] = [];
  const input = (n: number, code: Parameters<typeof delivery.enqueue>[1]) =>
    delivery.enqueue(n, code);
  const draw = (frame: Frame, rejection?: InputRejection) =>
    draws.push(() => view.render(frame, input, { rejection }));
  const delivery = createFrameDelivery(draw, (r) => draw(accepted, r));
  delivery.publish(accepted);
  draws.shift()?.();
  let running: (() => void) | undefined;
  const field = () => host.querySelector('input') as HTMLInputElement;
  field().focus();
  return {
    field,
    enter: () =>
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', cancelable: true })
      ),
    /** Put a text at the caret, over what is selected. */
    put(text: string, from: number, to = from) {
      const el = field();
      el.setSelectionRange(from, to);
      el.setRangeText(text, from, to, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    /** One step of the worker or of the page. */
    step(which: number) {
      if (which) return draws.shift()?.();
      if (running) {
        running();
        return void (running = undefined);
      }
      const edit = delivery.take();
      if (edit)
        running = () => {
          const reply = guest.inputMessage(programs.length, ...edit) as
            | Update
            | Rejection;
          if ('type' in reply) delivery.reject(reply);
          else accepted = mergeUpdate(accepted, reply);
          accepted = delivery.reconcile(accepted, true);
          delivery.publish(accepted);
        };
    },
    rest() {
      for (let i = 0; i < 400; i++) this.step(i % 2);
    },
    said() {
      const [node] = accepted.nodes;
      if (node.type !== 'view') throw Error('No view');
      return {
        word: node.items.find((p) => p.type === 'text')?.text,
        list: node.items.at(-1)?.text?.split('|').filter(Boolean),
      };
    },
    close() {
      view.destroy();
      host.remove();
      guest.dispose();
    },
  };
}
const letters = ['a', 'b', 'é', 'ß', '東', '😀', 'x y', '1'];

// Also when the label follows the text, so that every letter renames the field.
const renamed = [
  '"Hi " + word',
  'word.length < 5 ? "Word (too short)" : "Word"',
  'word === "" ? "Type a word" : "Your word"',
  // No word stays, and Enter takes it back to the first label.
  'word ? "Nice" : "Type here"',
  'word.length > 2 ? "Fine" : "Too short"',
];
test.each(['"W"', ...renamed])('whatever the timing, the field and the answer end with what was typed: %s', (label) => {
  for (let seed = 1; seed <= 60; seed++) {
    const next = random(seed);
    const d = desk('setWord', '', label);
    let text = '';
    for (let i = 0; i < 40; i++) {
      if (next(3)) d.step(next(2));
      else {
        // Between characters, as a caret is.
        const all = [...text];
        const from = next(all.length + 1);
        const to = next(4) ? from : Math.min(all.length, from + next(3));
        const added = next(5) ? letters[next(letters.length)] : '';
        const at = (n: number) => all.slice(0, n).join('').length;
        d.put(added, at(from), at(to));
        text = all.slice(0, from).join('') + added + all.slice(to).join('');
      }
      expect(d.field().value, `seed ${seed}`).toBe(text);
    }
    d.rest();
    expect([d.field().value, d.said().word], `seed ${seed}`).toEqual([text, text]);
    d.close();
  }
}, 30_000);

// Also when the label counts the words, so that Enter renames the field.
test.each(['"W"', '"Word " + (list.length + 1)', ...renamed])('whatever the timing, every letter is in the word it was typed for: %s', (label) => {
  for (let seed = 1; seed <= 60; seed++) {
    const next = random(seed);
    const d = desk('(t) => setWord(t.toUpperCase())', 'maxLength={8}', label);
    const typed: string[] = [''];
    let n = 0;
    for (let i = 0; i < 60; i++) {
      const { length } = typed[typed.length - 1];
      const act = next(4);
      if (act < 2) d.step(act);
      else if (length > 3 && act === 2) {
        d.enter();
        typed.push('');
      } else if (length < 8) {
        const c = 'abcdefghijklmnopqrstuvwxyz'[n++ % 26];
        const end = d.field().value.length;
        d.put(c, end);
        typed[typed.length - 1] += c;
      }
    }
    d.rest();
    const words = typed.map((w) => w.toUpperCase());
    expect(
      [...(d.said().list ?? []), d.said().word, d.field().value],
      `seed ${seed}`
    ).toEqual([...words, words.at(-1)]);
    d.close();
  }
}, 30_000);
