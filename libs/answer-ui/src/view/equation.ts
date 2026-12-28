import type { ViewItem } from '../api.js';
import { checkEquation } from './equation-check.js';
import { disable, type Part } from './part.js';

type Item = ViewItem & { original: string; attempt?: string };

/** Keep edits, feedback and the optional example entirely in the renderer. */
function mount(el: HTMLElement) {
  el.className = 'equation';
  el.setAttribute('role', 'group');
  const title = document.createElement('b');
  title.setAttribute('aria-hidden', 'true');
  const original = document.createElement('div');
  original.dir = 'ltr';
  original.className = 'equation-original';
  const label = document.createElement('label');
  label.className = 'choice words';
  const input = document.createElement('input');
  input.type = 'text';
  input.dir = 'ltr';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
  };
  label.append('Your next line', input);
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  const example = document.createElement('div');
  example.className = 'equation-example';
  example.setAttribute('aria-live', 'polite');
  el.append(title, original, label, status, button, example);

  let seed: Item | undefined;
  let witness: ReturnType<typeof checkEquation>['example'];
  function reveal(show: boolean) {
    button.setAttribute('aria-expanded', String(show));
    button.textContent = show ? 'Hide the example' : 'Show a value that fails';
    example.replaceChildren();
    if (!show || !witness) return;
    const value = document.createElement('b');
    value.textContent = 'At x = ' + witness.x;
    example.append(value);
    for (const [name, text] of [
      ['Original', witness.original],
      ['Your line', witness.attempt],
    ]) {
      const line = document.createElement('div');
      const math = document.createElement('bdi');
      math.dir = 'ltr';
      math.textContent = text;
      line.append(name + ' ', math);
      example.append(line);
    }
  }
  function show(result: ReturnType<typeof checkEquation>) {
    if (status.textContent !== result.message)
      status.textContent = result.message;
    el.dataset.check =
      result.equivalent === undefined
        ? 'open'
        : result.equivalent
        ? 'same'
        : 'different';
    witness = result.example;
    button.hidden = !witness;
    reveal(false);
  }
  button.onclick = () => {
    if (!input.disabled) reveal(!example.childElementCount);
  };
  // The browser removes line breaks from a text field. Pasting "2\n3"
  // must never silently check a different number, 23.
  input.addEventListener('paste', (event) => {
    if (input.disabled) return;
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (/[\n\r\u2028\u2029]/.test(text.trim())) {
      event.preventDefault();
      show({ message: 'Paste one line of algebra at a time.' });
    }
  });
  const check = () => show(checkEquation(original.textContent, input.value));
  input.oninput = () => {
    if (!input.disabled) check();
  };
  return (p: Item, disabled: boolean) => {
    input.disabled = disabled;
    disable(button, disabled);
    if (
      seed &&
      seed.original === p.original &&
      seed.attempt === p.attempt &&
      seed.label === p.label
    )
      return;
    seed = p;
    el.setAttribute('aria-label', p.label || 'Check an equation');
    title.textContent = p.label ?? '';
    title.hidden = !p.label;
    original.textContent = p.original;
    input.value = p.attempt ?? '';
    check();
  };
}

const mounted = new WeakMap<HTMLElement, ReturnType<typeof mount>>();

export const equationPart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    let update = mounted.get(el);
    if (!update) mounted.set(el, (update = mount(el)));
    update(item as Item, disabled || !!item.disabled);
  },
  focus: (el) => el.querySelector('input'),
};
