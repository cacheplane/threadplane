import type { AnswerUiSources, ViewItem } from '../api.js';
import type { Part } from './part.js';

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string
) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (node instanceof HTMLButtonElement) node.type = 'button';
  return node;
}

export function status(text = '') {
  const node = element('output', text);
  node.setAttribute('role', 'status');
  return node;
}

interface Mounted {
  dispose?(): void;
  disabled?(off: boolean): void;
}

/** Local controls never send a value into generated code. A change of source
 * starts a new interaction and releases the previous grant immediately. */
export function evidencePart(
  build: (
    el: HTMLElement,
    item: ViewItem,
    sources?: AnswerUiSources
  ) => Mounted | undefined
): Part {
  const instances = new WeakMap<
    HTMLElement,
    Mounted & { key: string; sources?: AnswerUiSources }
  >();
  function leave(el: HTMLElement) {
    instances.get(el)?.dispose?.();
    instances.delete(el);
    el.replaceChildren();
  }
  return {
    make: () => element('div'),
    draw(el, item, { sources, disabled }) {
      const key = JSON.stringify(item);
      let state = instances.get(el);
      if (!state || state.key !== key || state.sources !== sources) {
        leave(el);
        el.classList.add('evidence');
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', item.label ?? item.tag);
        if (item.label) el.append(element('strong', item.label));
        const actions = build(el, item, sources);
        if (!actions) el.append(status('Source unavailable for this answer.'));
        state = { key, sources, ...actions };
        instances.set(el, state);
      }
      for (const control of Array.from(
        el.querySelectorAll('input, button, select')
      )) {
        (control as HTMLInputElement).disabled = disabled;
      }
      state.disabled?.(disabled);
    },
    focus: (el) =>
      el.querySelector('button:not(:disabled), input:not(:disabled)'),
    leave,
  };
}
