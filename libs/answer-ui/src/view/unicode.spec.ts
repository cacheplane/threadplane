// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { unicodePart } from './unicode';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function mount(original: string, limit?: number) {
  const el = document.body.appendChild(unicodePart.make());
  const press = vi.fn();
  const draw = (over: Partial<ViewItem> = {}, disabled = false) =>
    unicodePart.draw(
      el,
      { tag: 'unicode', depth: 0, original, limit, ...over },
      { i: 0, disabled, press }
    );
  draw();
  const input = el.querySelector('textarea');
  if (!input) throw Error('Missing text');
  const edit = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };
  const forms = Array.from(
    el.querySelectorAll<HTMLButtonElement>('.unicode-forms button')
  );
  const status = () => el.querySelector('[role=status]')?.textContent;
  const counts = () =>
    Array.from(el.querySelectorAll('[role=status] b'), (b) => b.textContent);
  const chips = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('[role=toolbar] button'));
  const detail = () => el.querySelector('.tokens-now')?.textContent;
  return { el, press, draw, input, edit, forms, status, counts, chips, detail };
}

test('compares forms without changing the text, and measures the selected form against the limit', () => {
  const { el, input, forms, counts, status, detail, press } = mount(
    'Crème brûlée 🍮',
    20
  );
  expect(unicodePart.focus?.(el)).toBe(input);
  expect(input.getAttribute('aria-label')).toBe('Text');
  expect(forms.map((b) => b.textContent)).toEqual([
    'Original 20 bytes',
    'NFC 20 bytes',
    'NFD 23 bytes',
  ]);
  expect(counts()).toEqual(['14', '14', '15', '20']);
  expect(status()).toContain('UTF-8 bytes 20');
  expect(status()).toContain('At the 20-byte limit');
  expect(detail()).toContain('U+00E8');
  forms[2].click();
  expect(forms.map((b) => b.getAttribute('aria-pressed'))).toEqual([
    'false',
    'false',
    'true',
  ]);
  expect(counts()).toEqual(['14', '17', '18', '23']);
  expect(status()).toContain('3 bytes over');
  expect(detail()).toContain('U+0065 U+0300');
  expect(detail()).toContain('UTF-8 65 CC 80');
  expect(input.value).toBe('Crème brûlée 🍮');
  forms[1].click();
  expect(detail()).toContain('UTF-8 C3 A8');
  expect(press).not.toHaveBeenCalled();
});

test('inspects a whole emoji with the keyboard and keeps one tab stop among the graphemes', () => {
  const { chips, counts, detail, edit } = mount('👨‍👩‍👧');
  expect(counts()).toEqual(['1', '5', '8', '18']);
  expect(detail()).toContain('U+1F468 U+200D U+1F469 U+200D U+1F467');
  edit('👍🏽🇺🇸');
  expect(counts()).toEqual(['2', '4', '8', '16']);
  expect(chips()).toHaveLength(2);
  expect(detail()).toContain('F0 9F 91 8D F0 9F 8F BD');
  const [thumb, flag] = chips();
  thumb.focus();
  thumb.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
  );
  expect(document.activeElement).toBe(flag);
  expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, 0]);
  expect(detail()).toContain('U+1F1FA U+1F1F8');
  thumb.click();
  expect(detail()).toContain('U+1F44D U+1F3FD');
});

test('keeps whitespace visible, measures original line endings and accepts empty text and a zero limit', () => {
  const { chips, counts, status, edit, detail } = mount('\r\n', 0);
  expect(counts()).toEqual(['1', '2', '2', '2']);
  expect(detail()).toContain('UTF-8 0D 0A');
  edit(' \t\n');
  expect(chips().map((b) => b.textContent)).toEqual(['Space', 'Tab', 'LF']);
  chips()[1].click();
  expect(detail()).toContain('U+0009');
  edit('');
  expect(status()).toContain('At the 0-byte limit');
  expect(counts()).toEqual(['0', '0', '0', '0']);
  expect(chips()).toHaveLength(0);
  expect(detail()).not.toContain('U+0009');
  edit('a');
  expect(status()).toContain('1 byte over');
});

test('reports unavailable segmentation and lets the reader inspect code points instead', () => {
  vi.stubGlobal('Intl', { Segmenter: undefined });
  const { chips, counts, el, detail } = mount('e\u0301');
  expect(counts()).toEqual(['Unavailable', '2', '2', '3']);
  expect(el.querySelector('[role=toolbar]')?.getAttribute('aria-label')).toBe(
    'Inspect a code point'
  );
  expect(chips()).toHaveLength(2);
  chips()[1].click();
  expect(detail()).toContain('U+0301');
});

test('waits for a composition to finish and leaves the caret in place on a repeated frame', () => {
  const { input, draw, counts, status } = mount('x', 4096);
  input.focus();
  input.value = 'ka';
  input.dispatchEvent(new InputEvent('input', { isComposing: true }));
  expect(counts()).toEqual(['1', '1', '1', '1']);
  input.value = 'か';
  input.dispatchEvent(new Event('compositionend'));
  expect(counts()).toEqual(['1', '1', '1', '3']);
  expect(status()).toContain('4093 bytes under');
  input.setSelectionRange(0, 0);
  draw();
  expect(document.activeElement).toBe(input);
  expect(input.selectionStart).toBe(0);
  expect(input.value).toBe('か');
});

test('keeps the draft, focus and local selection on redraw and ignores edits when disabled', () => {
  const { input, edit, draw, forms, counts, chips, detail, press } = mount(
    'abc',
    4
  );
  input.focus();
  edit('Ae\u0301');
  forms[1].click();
  expect(counts()).toEqual(['2', '2', '2', '3']);
  draw({ limit: 3 });
  expect(input.value).toBe('Ae\u0301');
  expect(counts()).toEqual(['2', '2', '2', '3']);
  const first = chips()[0];
  first.click();
  draw({}, true);
  expect(document.activeElement).toBe(first);
  expect(input.disabled).toBe(true);
  expect(forms.every((b) => b.disabled)).toBe(true);
  edit('discard');
  forms[2].click();
  chips()[1].click();
  expect(detail()).toContain('U+0041');
  expect(input.value).toBe('Ae\u0301');
  draw({ disabled: true });
  expect(input.disabled).toBe(true);
  draw({ original: '🍮' });
  expect(input.disabled).toBe(false);
  expect(input.value).toBe('🍮');
  expect(counts()).toEqual(['1', '1', '2', '4']);
  expect(press).not.toHaveBeenCalled();
});

test('rejects an oversized paste as a whole and keeps text out of markup', () => {
  const { el, input, edit, draw, counts, status } = mount('🍮'.repeat(128));
  expect(counts()).toEqual(['128', '128', '256', '512']);
  edit('X'.repeat(255) + '🍮');
  expect(status()).toContain('256 UTF-16 units');
  expect(input.value).toBe('🍮'.repeat(128));
  draw({ label: '<img src=x>', original: '</textarea><script>' });
  expect(el.textContent).toContain('<img src=x>');
  expect(input.value).toBe('</textarea><script>');
  expect(el.querySelector('img, script')).toBeNull();
  expect(input.name).toBe('');
});
