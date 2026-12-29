import type { ViewItem } from '../api.js';
import { disable, type Part } from './part.js';
import { characters } from './text.js';
import { drawTokens, type TokenPart } from './tokens.js';

const forms = ['Original', 'NFC', 'NFD'] as const;
const hex = (n: number, width: number) =>
  n.toString(16).toUpperCase().padStart(width, '0');
const bytes = (n: number) => n + (n === 1 ? ' byte' : ' bytes');
const spaces: Record<string, string> = {
  ' ': 'Space',
  '\t': 'Tab',
  '\n': 'LF',
  '\r': 'CR',
  '\r\n': 'CRLF',
  '\u00a0': 'NBSP',
  '\u200b': 'Zero-width space',
  '\u200d': 'Zero-width joiner',
};

function token(text: string, encoder: TextEncoder): TokenPart {
  const points = Array.from(text, (c) => 'U+' + hex(c.codePointAt(0) ?? 0, 4));
  const encoded = Array.from(encoder.encode(text), (n) => hex(n, 2));
  // Give a standalone invisible character a visible, selectable name.
  const label =
    spaces[text] ??
    (/^[\s\p{Cc}\p{Cf}]+$/u.test(text)
      ? points.join(' ')
      : /^\p{M}/u.test(text)
      ? '◌' + text
      : text);
  return [label, points.join(' ') + '\nUTF-8 ' + encoded.join(' ')];
}

function mount(el: HTMLElement) {
  const encoder = new TextEncoder();
  const segmented = typeof Intl.Segmenter === 'function';
  el.className = 'unicode';
  el.setAttribute('role', 'group');
  const title = document.createElement('b');
  title.setAttribute('aria-hidden', 'true');
  const label = document.createElement('label');
  label.className = 'choice words';
  const input = document.createElement('textarea');
  input.setAttribute('aria-label', 'Text');
  input.rows = 2;
  input.dir = 'auto';
  input.spellcheck = false;
  input.autocomplete = input.autocapitalize = 'off';
  input.setAttribute('autocorrect', 'off');
  label.append('Text', input);
  const choices = document.createElement('div');
  choices.className = 'unicode-forms';
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', 'Normalization');
  const buttons = forms.map((form, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    const size = document.createElement('small');
    button.append(form + ' ', size);
    button.onclick = () => {
      if (input.disabled || selected === i) return;
      selected = i;
      measure();
    };
    choices.append(button);
    return { button, size };
  });
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  function reading(name: string) {
    const cell = document.createElement('div');
    const value = document.createElement('b');
    cell.append(name + ' ', value);
    status.append(cell);
    return (n: number | string) => {
      if (value.textContent !== String(n)) value.textContent = String(n);
    };
  }
  const graphemes = reading('Graphemes');
  const points = reading('Code points');
  const units = reading('UTF-16 units');
  const byteCount = reading('UTF-8 bytes');
  const budget = document.createElement('span');
  const warning = document.createElement('span');
  status.append(budget, warning);
  const inspector = document.createElement('div');
  el.append(title, label, choices, status, inspector);

  let source: ViewItem | undefined;
  let original = '';
  let selected = 0;
  let mark = 0;
  let parts: TokenPart[] = [];
  function inspect(at: number) {
    mark = at;
    drawTokens(
      inspector,
      {
        label: segmented ? 'Inspect a grapheme' : 'Inspect a code point',
        parts,
        mark,
        scrub: true,
      },
      { mark: inspect },
      { disabled: input.disabled }
    );
    inspector.hidden = !parts.length;
  }

  function measure(reset = false) {
    const texts = forms.map((form) =>
      form === 'Original' ? original : original.normalize(form)
    );
    const sizes = texts.map((text) => encoder.encode(text).length);
    buttons.forEach(({ button, size }, i) => {
      button.setAttribute('aria-pressed', String(selected === i));
      size.textContent = bytes(sizes[i]);
    });
    const text = texts[selected];
    const chunks = Array.from(characters(text));
    graphemes(segmented ? chunks.length : 'Unavailable');
    points(Array.from(text).length);
    units(text.length);
    byteCount(sizes[selected]);
    const limit = source?.limit;
    budget.toggleAttribute(
      'data-over',
      limit !== undefined && sizes[selected] > limit
    );
    if (limit === undefined) budget.textContent = '';
    else {
      const left = limit - sizes[selected];
      const difference =
        left === 0
          ? 'At'
          : bytes(Math.abs(left)) + (left > 0 ? ' under' : ' over');
      budget.textContent = difference + ' the ' + limit + '-byte limit';
    }
    warning.textContent = '';
    // Start at the first non-ASCII or compound character when possible.
    if (reset)
      mark = chunks.findIndex((s) => s.length > 1 || s.charCodeAt(0) > 127);
    parts = chunks.map((s) => token(s, encoder));
    inspect(Math.max(0, Math.min(mark, parts.length - 1)));
  }

  function edit() {
    // A native maxlength could silently cut a paste inside a grapheme.
    if (
      input.disabled ||
      input.value.length > 256 ||
      /\p{Cs}/u.test(input.value)
    ) {
      if (!input.disabled)
        warning.textContent =
          'Edit rejected. Use complete characters up to 256 UTF-16 units.';
      input.value = original;
      return;
    }
    original = input.value;
    measure(true);
  }
  input.oninput = (event) => {
    if ('isComposing' in event && event.isComposing) return;
    edit();
  };
  input.addEventListener('compositionend', edit);

  return (item: ViewItem, disabled: boolean) => {
    const reset = !source || item.original !== source.original;
    if (
      !reset &&
      source?.limit === item.limit &&
      source?.label === item.label &&
      input.disabled === disabled
    )
      return;
    source = item;
    el.setAttribute('aria-label', item.label || 'Unicode inspector');
    title.textContent = item.label ?? '';
    title.hidden = !item.label;
    input.disabled = disabled;
    buttons.forEach(({ button }) => disable(button, disabled));
    if (reset) {
      selected = 0;
      // Textareas convert CR and CRLF to LF. Keep the supplied sequence
      // for an exact byte count until the person edits the field.
      original = item.original ?? '';
      input.value = original;
    }
    measure(reset);
  };
}

const mounted = new WeakMap<HTMLElement, ReturnType<typeof mount>>();

export const unicodePart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    let update = mounted.get(el);
    if (!update) mounted.set(el, (update = mount(el)));
    update(item, disabled || !!item.disabled);
  },
  focus: (el) => el.querySelector('textarea'),
};
