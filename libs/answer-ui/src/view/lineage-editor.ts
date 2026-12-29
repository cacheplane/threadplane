import {
  readSheet,
  sheetLimit,
  tooLarge,
  type SheetInput,
} from './lineage-data.js';
import { fillSelect } from './part.js';

/** Neither fields nor column selectors have names that a surrounding form could submit. */
export function sheetEditor(
  name: string,
  valueName: string,
  report: (message: string) => void
) {
  const el = document.createElement('div');
  const label = document.createElement('label');
  const area = document.createElement('textarea');
  area.setAttribute('aria-label', name);
  area.rows = 4;
  area.wrap = 'off';
  area.spellcheck = false;
  area.autocomplete = area.autocapitalize = 'off';
  area.setAttribute('autocorrect', 'off');
  area.placeholder = 'Key\t' + valueName;
  label.append(name, area);
  el.append(label);
  const fields = document.createElement('div');
  fields.className = 'lineage-columns';
  el.append(fields);
  function field(caption: string, title: string) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.setAttribute('aria-label', title);
    select.onchange = () => report('');
    label.append(caption, select);
    fields.append(label);
    return select;
  }
  const key = field('Key', name + ' key');
  const value = field(valueName, valueName);
  const show = (head: string[], first: number, second: number) => {
    fields.hidden = !head.length;
    fillSelect(key, head);
    fillSelect(value, head);
    key.selectedIndex = first;
    value.selectedIndex = second;
  };
  function load(input?: SheetInput) {
    area.value = input?.text ?? '';
    show(
      input ? readSheet(input.text, name).head : [],
      input?.key ?? 0,
      input?.value ?? 1
    );
  }
  area.oninput = () => {
    if (area.disabled) return;
    // A native maxlength could silently discard the tail of a paste, leaving
    // a valid-looking but incomplete table. Reject the whole edit instead.
    if (area.value.length > sheetLimit) {
      load();
      report(tooLarge);
      return;
    }
    try {
      const head = readSheet(area.value, name).head;
      const first = head.indexOf(key.value);
      const second = head.indexOf(value.value);
      if (first >= 0 && second >= 0) show(head, first, second);
      else show(head, 0, 1);
      report('');
    } catch (error) {
      show([], -1, -1);
      report((error as Error).message);
    }
  };
  return {
    el,
    area,
    load,
    read: (): SheetInput => ({
      text: area.value,
      key: key.selectedIndex,
      value: value.selectedIndex,
    }),
  };
}
