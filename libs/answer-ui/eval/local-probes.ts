import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import type { ViewItem } from '../src/api';
import { localFields } from '../src/parts/local';
import { tagParts } from '../src/view/parts';
import type { Probe } from './describe.mts';
import { localSources } from './local-sources';

/** Text from the real results, never a reflected input, selected option,
 * checkbox or table mark. Preserve whitespace in a revised document. */
function results(el: HTMLElement) {
  const words = (node: Node): string =>
    node.childNodes.length
      ? Array.from(node.childNodes, words).join(' ')
      : node.textContent ?? '';
  const output: string[] = [];
  for (const node of Array.from(
    el.querySelectorAll<HTMLElement>(
      '[role=status], .lineage-detail, table tr, pre, .counterexample [aria-live], .equation-example, img'
    )
  )) {
    if (node.closest('[hidden]')) continue;
    if (node.tagName === 'PRE') output.push(JSON.stringify(node.textContent));
    else if (node.tagName === 'IMG')
      output.push(
        [node.getAttribute('alt'), node.style.clipPath]
          .filter(Boolean)
          .join(' · ')
      );
    else if (node.tagName === 'TR')
      output.push(Array.from(node.children, words).join(' | '));
    else if (node.classList.contains('lineage-detail'))
      output.push(node.firstChild?.textContent ?? '');
    else output.push(words(node).trim());
  }
  return output.filter(Boolean);
}

/** One edit per local item, through exactly the controls available in that
 * mount. In particular, a reference without a grant offers no controls. */
function edit(el: HTMLElement, item: ViewItem, event: typeof Event) {
  function change(input: HTMLInputElement | HTMLSelectElement, value: string) {
    input.value = value;
    input.dispatchEvent(
      new event(input.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true,
      })
    );
    return (input.getAttribute('aria-label') || 'Next line') + ' → ' + value;
  }
  function press(button?: HTMLElement | null) {
    if (!button || button.closest('[hidden], :disabled, [aria-disabled=true]'))
      return;
    const label = button.textContent;
    button.click();
    return label;
  }
  switch (item.tag) {
    case 'traces':
    case 'lineage':
      return press(
        el.querySelector<HTMLButtonElement>('tbody button[aria-pressed=false]')
      );
    case 'edits': {
      const box = el.querySelector<HTMLInputElement>('input[type=checkbox]');
      if (!box || box.disabled) return;
      box.click();
      return 'Uncheck change 1';
    }
    case 'unicode': {
      const input = el.querySelector<HTMLTextAreaElement>('textarea');
      if (!input || input.disabled) return;
      input.value = input.value.length === 1 ? '🍮' : 'A';
      input.dispatchEvent(new event('input', { bubbles: true }));
      return 'Change text';
    }
    case 'motion': {
      const input = el.querySelector<HTMLInputElement>('input[aria-label="Time"]');
      if (!input || input.disabled) return;
      return change(input, input.value === input.min ? input.max : input.min);
    }
    case 'equation': {
      const input = el.querySelector('input');
      if (!input || input.disabled) return;
      return change(
        input,
        el.dataset.check === 'same' ? 'x = x + 1' : item.original ?? ''
      );
    }
    case 'slice':
      return press(
        el.querySelector<HTMLButtonElement>(
          `button[aria-label="Set offset to ${
            item.offset === 1.5 || item.offset === undefined ? '0.5' : '1.5'
          }"]`
        )
      );
    case 'regions': {
      const button = el.querySelector('button');
      if (button) return press(button);
      const input = el.querySelector<HTMLInputElement>('input[type=range]');
      if (input && !input.disabled) return change(input, '75');
      return;
    }
    case 'counterexample': {
      const select = el.querySelector<HTMLSelectElement>(
        'select[aria-label="Max length"]'
      );
      if (!select || select.disabled) return;
      return change(
        select,
        String(
          select.selectedIndex +
            (select.selectedIndex === select.length - 1 ? -1 : 1)
        )
      );
    }
    case 'balance': {
      const fields = el.querySelectorAll<HTMLInputElement>(
        '.balance-fields input[aria-label$=" each"]:enabled'
      );
      const input = fields[fields.length - 1];
      if (!input) return;
      return change(
        input,
        String(input.valueAsNumber + (input.value === input.max ? -1 : 1))
      );
    }
    default:
      return;
  }
}

interface Reading {
  lines: string[];
  probe?: Probe;
}

/** Load jsdom only for answers with local views. The renderer needs two
 * browser globals for this synchronous draw. Restore the host even on error.
 * No scripts, downloads, clipboard or user-provided files are enabled. */
function draw(item: ViewItem, interact: boolean, parts: typeof tagParts): Reading {
  const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
    JSDOM: new () => { window: Window & typeof globalThis };
  };
  const { window } = new JSDOM();
  const previous = new Map<string, PropertyDescriptor | undefined>();
  try {
    for (const key of ['document', 'HTMLButtonElement'] as const) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, {
        configurable: true,
        value: window[key],
      });
    }
    const part = parts[item.tag];
    if (!part) throw Error('No renderer for ' + item.tag);
    const el = document.body.appendChild(part.make());
    el.dataset.primitive = item.tag;
    let sent = false;
    try {
      part.draw(el, item, {
        i: 0,
        sources: localSources,
        disabled: !!item.disabled,
        press: () => {
          sent = true;
        },
      });
      const lines = results(el);
      if (!interact || item.disabled) return { lines };
      const action = edit(el, item, window.Event);
      if (!action) return { lines };
      const after = results(el);
      const probe: Probe = {
        did: item.tag + ' → ' + action.slice(0, 90),
        now: after
          .filter((line) => !lines.includes(line))
          .slice(0, 14)
          .map((line) => line.slice(0, 200)),
        outputChanged: !isDeepStrictEqual(lines, after),
      };
      if (sent) probe.refused = true;
      return { lines, probe };
    } finally {
      part.leave?.(el);
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    window.close();
  }
}

/** Guest probes replay the whole frame. Cache the unedited reading of
 * identical local items so a guest control doesn't re-run a local action. */
export function localReader(parts = tagParts) {
  const seen = new Map<string, Reading & { attempted: boolean }>();
  return (item: ViewItem, interact = false) => {
    if (!Object.hasOwn(localFields, item.tag)) return;
    const key = JSON.stringify(item);
    let view = seen.get(key);
    if (!view || (interact && !view.attempted)) {
      view = { ...draw(item, interact, parts), attempted: interact };
      seen.set(key, view);
    }
    return view;
  };
}
