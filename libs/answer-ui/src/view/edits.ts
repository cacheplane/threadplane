import type { ViewItem } from '../api.js';
import { element, evidencePart, status } from './evidence.js';

type Changes = NonNullable<ViewItem['changes']>;
// Preserve tabs, CRLF and trailing spaces. Reject hidden direction controls.
const unsafe = /(?![\t\r\n])[\p{Cc}\p{Cs}\p{Bidi_Control}\u200b]/u;

export function editSource(
  source: string,
  changes: Changes,
  active: boolean[]
) {
  const spans: { start: number; end: number; text: string }[] = [];
  if (source.length > 16384 || unsafe.test(source))
    return { error: 'Check the length and hidden characters in the original.' };
  for (const [i, [from, to, occurrence]] of changes.entries()) {
    if (!active[i]) continue;
    if (!from || unsafe.test(from) || unsafe.test(to))
      return { error: 'Check the text of change ' + (i + 1) + '.' };
    let start = -1;
    for (let j = 0; j < (occurrence ?? 1); j++) {
      start = source.indexOf(from, start + 1);
      if (start < 0)
        return {
          error: 'Change ' + (i + 1) + ' no longer matches the original.',
        };
    }
    if (!occurrence && source.indexOf(from, start + 1) >= 0)
      return { error: 'Change ' + (i + 1) + ' matches more than once.' };
    spans.push({ start, end: start + from.length, text: to });
  }
  let at = 0,
    text = '';
  for (const span of spans.sort((a, b) => a.start - b.start)) {
    if (span.start < at)
      return { error: 'These changes overlap. Select one of them.' };
    text += source.slice(at, span.start) + span.text;
    at = span.end;
  }
  return { text: text + source.slice(at) };
}

export const editsPart = evidencePart((el, p, sources) => {
  const grant = p.source ? sources?.get(p.source) : undefined;
  const source = p.source
    ? grant?.kind === 'text'
      ? grant.text
      : undefined
    : p.original;
  if (source === undefined || !p.changes) return undefined;
  const changes = p.changes;
  const selected = changes.map(() => true);
  const preview = element('pre');
  preview.tabIndex = 0;
  preview.setAttribute('aria-label', 'Selected revision');
  const notice = status();
  const clipboard = el.ownerDocument.defaultView?.navigator.clipboard;
  const copy = element('button', 'Copy revision');
  let off = false,
    version = 0;
  const update = () => {
    version++;
    const result = editSource(source, changes, selected);
    preview.hidden = result.text === undefined;
    preview.textContent = result.text ?? '';
    notice.textContent = result.error ?? '';
    copy.disabled = off || result.text === undefined;
    copy.onclick = async () => {
      if (off || result.text === undefined || !clipboard) return;
      const current = version;
      try {
        await clipboard.writeText(result.text);
        if (current === version) notice.textContent = 'Copied';
      } catch {
        if (current === version)
          notice.textContent = 'Select the preview to copy it.';
      }
    };
  };
  changes.forEach(([from, to, n], i) => {
    const row = element('label');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = true;
    input.onchange = () => {
      selected[i] = input.checked;
      update();
    };
    const name = element('span');
    name.append(
      element('del', from),
      document.createTextNode(' → '),
      element('ins', to || 'Delete')
    );
    if (n) name.append(document.createTextNode(' (match ' + n + ')'));
    row.append(input, name);
    el.append(row);
  });
  el.append(preview, notice);
  if (clipboard) el.append(copy);
  return {
    disabled(value) {
      off = value;
      update();
    },
    dispose() {
      off = true;
      version++;
      copy.disabled = true;
      copy.onclick = null;
      preview.textContent = '';
      for (const box of Array.from(el.querySelectorAll('input')))
        box.onchange = null;
    },
  };
});
