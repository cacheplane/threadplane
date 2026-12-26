// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { Frame, InputValue, TextEdit, ViewItem } from '../api';
import { viewChange } from './codes';
import { createAnswerUiView } from './dom';

afterEach(() => document.body.replaceChildren());

const base: ViewItem = {
  tag: 'input',
  depth: 0,
  type: 'text',
  label: 'Spice',
  text: '',
  change: true,
  enter: true,
};
function mounted(first: Partial<ViewItem> = {}, before: ViewItem[] = []) {
  const host = document.createElement('div');
  document.body.append(host);
  const view = createAnswerUiView(host);
  const sent: TextEdit[] = [];
  let n = 0;
  const input = (_: number, value: InputValue) => {
    if (typeof value === 'object') sent.push(value);
  };
  const draw = (
    next: Partial<ViewItem> = {},
    lead = before,
    state: Parameters<typeof view.render>[2] = {}
  ) => {
    const items = [...lead, { ...base, ...first, ...next }];
    view.render(
      { revision: 1, nodes: [{ type: 'view', items }] } as Frame,
      input,
      state
    );
  };
  draw();
  const field = () => {
    const el = host.querySelector('input');
    if (!el) throw Error('No field');
    return el;
  };
  return {
    host,
    view,
    sent,
    draw,
    field,
    /** Type as a browser does, with the caret after the new text. */
    type(text: string, caret = text.length, composing = false) {
      const el = field();
      el.value = text;
      el.setSelectionRange(caret, caret);
      const event = new Event('input', { bubbles: true });
      Object.assign(event, { isComposing: composing });
      el.dispatchEvent(event);
      n = sent.at(-1)?.n ?? n;
    },
    /** The answer to all that was sent. */
    answer: (text: string, more: Partial<ViewItem> = {}) =>
      draw({ text, heard: sent.at(-1)?.n, ...more }),
    key(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      field().dispatchEvent(event);
      return event.defaultPrevented;
    },
  };
}

test('a text field is a plain field with a name, and leaves helpers out of it', () => {
  const { field, host } = mounted({ text: 'mace' });
  const el = field();
  expect(el.type).toBe('text');
  expect(el.value).toBe('mace');
  expect(el.getAttribute('aria-label')).toBe('Spice');
  expect(host.querySelector('label span')?.textContent).toBe('Spice');
  // What a person types is a guess or a word of their own: nothing may change
  // it, underline it, fill it in or offer to save it.
  for (const [name, value] of Object.entries({
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    dir: 'auto',
    enterkeyhint: 'done',
  }))
    expect(el.getAttribute(name), name).toBe(value);
  expect(el.name + el.id).toBe('');
});

test('typing sends the whole text and what it began from', () => {
  const { type, sent } = mounted({}, [{ tag: 'text', depth: 0, text: 'Hi' }]);
  type('m');
  type('ma');
  expect(sent).toMatchObject([
    { item: 1, text: 'm', from: '' },
    { item: 1, text: 'ma', from: 'm' },
  ]);
  expect(sent[1].n).toBeGreaterThan(sent[0].n ?? Infinity);
});

test('a frame that is behind the typing leaves the text and the caret alone', () => {
  const { type, sent, draw, field, answer } = mounted();
  field().focus();
  type('m');
  const { n } = sent[0];
  type('mca', 1);
  draw({ text: 'M', heard: n });
  draw({ text: '' });
  expect(field().value).toBe('mca');
  expect(field().selectionStart).toBe(1);
  // The frame that knows it all has the last word, around the caret.
  answer('MCA');
  expect(field().value).toBe('MCA');
  expect(field().selectionStart).toBe(1);
  answer('(MCA)');
  answer('');
  expect(field().value).toBe('');
});

test('a clock that clears the field while nobody types does so', () => {
  const { type, answer, field, sent, draw } = mounted();
  type('mace');
  answer('mace');
  draw({ text: '', heard: sent[0].n });
  expect(field().value).toBe('');
});

test('composition is never interrupted, and its end is sent and settled', () => {
  const { type, sent, answer, field } = mounted({ maxLength: 2 });
  const el = field();
  el.focus();
  el.dispatchEvent(new CompositionEvent('compositionstart'));
  type('ni', 2, true);
  answer('NI');
  expect(el.value).toBe('ni');
  // Longer than the field while it is spelled out, which is not an answer.
  type('nih', 3, true);
  expect(el.value).toBe('nih');
  expect(sent).toHaveLength(1);
  type('你好', 2, true);
  el.dispatchEvent(new CompositionEvent('compositionend'));
  expect(sent.at(-1)?.text).toBe('你好');
  expect(el.value).toBe('你好');
  answer('你');
  expect(el.value).toBe('你');
});

test('Enter that ends a composition is not an Enter', () => {
  const { type, sent, key, field } = mounted();
  field().dispatchEvent(new CompositionEvent('compositionstart'));
  type('か', 1, true);
  expect(key('Enter', { isComposing: true })).toBe(false);
  field().dispatchEvent(new CompositionEvent('compositionend'));
  // Some browsers report the key only after the end.
  expect(key('Enter', { keyCode: 229 } as KeyboardEventInit)).toBe(false);
  expect(sent.some((edit) => edit.enter)).toBe(false);
  key('Enter');
  expect(sent.at(-1)?.enter).toBe(true);
});

test('Enter follows the text it is for, and never submits a form around the page', () => {
  const { type, sent, key, answer, field } = mounted();
  type('mace');
  expect(key('Enter')).toBe(true);
  // Not answered yet, so the text goes again as the last word on it.
  expect(sent.slice(1)).toMatchObject([
    { text: 'mace', from: 'mace', final: true },
    { enter: true },
  ]);
  answer('');
  expect(field().value).toBe('');
  type('sage');
  answer('sage');
  key('Enter', { repeat: true });
  expect(sent).toHaveLength(4);
  key('Enter');
  expect(sent.slice(4)).toMatchObject([{ enter: true }]);
});

test('without a handler Enter does nothing, also to a form around the page', () => {
  const { key, sent, field } = mounted({ enter: undefined });
  expect(key('Enter')).toBe(true);
  expect(sent).toEqual([]);
  expect(field().hasAttribute('enterkeyhint')).toBe(false);
  expect(key('a')).toBe(false);
  expect(key('Tab')).toBe(false);
});

test('a refused text stays while it is typed and gives way when the person is done', () => {
  const { type, sent, answer, field, draw } = mounted({ text: '5' });
  field().focus();
  type('-');
  // The client leaves it unanswered.
  draw({ text: '5' });
  expect(field().value).toBe('-');
  field().blur();
  expect(sent.at(-1)).toMatchObject({ text: '-', final: true });
  answer('5');
  expect(field().value).toBe('5');
  field().focus();
  field().blur();
  expect(sent).toHaveLength(2);
});

test('the limit cuts what was added at the caret and no character in two', () => {
  const { type, sent, field } = mounted({ text: 'abcd', maxLength: 6 });
  field().focus();
  type('ab👩‍👩‍👧cd', 10);
  expect(field().value).toBe('abcd');
  expect(sent).toEqual([]);
  type('abXYZcd', 5);
  expect(field().value).toBe('abXYcd');
  expect(field().selectionStart).toBe(4);
  expect(sent.at(-1)?.text).toBe('abXYcd');
});

test('typing ahead of an Enter is not cut by a text about to be cleared', () => {
  const { type, answer, field, key, sent } = mounted({ maxLength: 4 });
  type('mace');
  answer('mace');
  key('Enter');
  type('maced');
  type('macedi');
  expect(field().value).toBe('macedi');
  answer('di');
  expect(field().value).toBe('di');
  expect(sent.at(-1)).toMatchObject({ text: 'macedi', from: 'maced' });
  type('dillw');
  expect(field().value).toBe('dill');
});

test('an answer that starts again empties the field, also under the cursor', () => {
  const { type, answer, draw, field, sent } = mounted();
  field().focus();
  type('mace');
  answer('mace');
  draw({ text: '', heard: undefined });
  expect(field().value).toBe('');
  field().blur();
  expect(sent).toHaveLength(1);
});

test('a disabled field shows the text of the answer', () => {
  const { type, draw, field } = mounted();
  type('ma');
  draw({ text: 'sage', disabled: true, heard: 0 });
  expect(field().disabled).toBe(true);
  expect(field().value).toBe('sage');
});

test('a field keeps its text and caret when something appears above it or it is rebuilt', () => {
  const { type, draw, field } = mounted();
  field().focus();
  type('mca', 1);
  const el = field();
  draw({}, [{ tag: 'text', depth: 0, text: 'New' }]);
  expect(field()).toBe(el);
  draw({ depth: 1 }, [{ tag: 'box', depth: 0 }]);
  expect(field()).not.toBe(el);
  expect(document.activeElement).toBe(field());
  expect(field().value).toBe('mca');
  expect(field().selectionStart).toBe(1);
  // It is as unfinished as before.
  draw({ depth: 1 }, [{ tag: 'box', depth: 0 }]);
  expect(field().value).toBe('mca');
});

test('a field that was rebuilt while composing sends nothing from the old one', () => {
  const { type, draw, field, sent } = mounted();
  const el = field();
  el.focus();
  el.dispatchEvent(new CompositionEvent('compositionstart'));
  type('ni', 2, true);
  draw({ depth: 1 }, [{ tag: 'box', depth: 0 }]);
  const { length } = sent;
  el.value = 'nih';
  el.dispatchEvent(new CompositionEvent('compositionend'));
  expect(sent).toHaveLength(length);
});

test('Enter in a number field takes the number first', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const sent: InputValue[] = [];
  const item = { tag: 'input', depth: 0, type: 'number', label: 'Legs', min: 0, max: 10, value: 3, change: true };
  const draw = (more: object) =>
    view.render(
      { revision: 1, nodes: [{ type: 'view', items: [{ ...item, ...more }] }] } as Frame,
      (_, value) => sent.push(value)
    );
  draw({ enter: true });
  const el = host.querySelector('input') as HTMLInputElement;
  const press = (init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  };
  el.focus();
  el.value = '80';
  expect(press()).toBe(true);
  // Over the limit, so the nearest one, as when the person leaves the field.
  expect(sent).toEqual([viewChange(0, 10), { item: 0, label: 'Legs', enter: true }]);
  // Held down it acts once, and still submits no form around the page.
  expect(press({ repeat: true })).toBe(true);
  expect(sent).toHaveLength(2);
  expect(press({ isComposing: true })).toBe(false);
  // Without a handler the key is the browser's.
  draw({ enter: undefined });
  expect(press()).toBe(false);
  expect(sent).toHaveLength(2);
});

test('a number typed right after Enter is a new number', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const sent: InputValue[] = [];
  const draw = (value: number, depth = 0) =>
    view.render(
      {
        revision: 1,
        nodes: [
          {
            type: 'view',
            items: [
              ...(depth ? [{ tag: 'box', depth: 0 }] : []),
              { tag: 'input', depth, type: 'number', label: 'Legs', min: 0, max: 999, value, change: true, enter: true },
            ],
          },
        ],
      } as Frame,
      (_, value) => sent.push(value)
    );
  draw(0);
  const field = () => host.querySelector('input') as HTMLInputElement;
  const select = vi.spyOn(HTMLInputElement.prototype, 'select');
  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
  };
  const enter = () =>
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  field().focus();
  type('8');
  draw(8);
  expect(select).not.toHaveBeenCalled();
  enter();
  // All of it is selected, so the next digit takes its place.
  expect(select).toHaveBeenCalledTimes(1);
  // Also once the answer put another number there, or built the field again.
  draw(5);
  expect(field().value).toBe('5');
  expect(select).toHaveBeenCalledTimes(2);
  draw(6, 1);
  expect(document.activeElement).toBe(field());
  expect(select).toHaveBeenCalledTimes(3);
  // What is being typed is the person's again.
  type('1');
  draw(0, 1);
  type('12');
  draw(12, 1);
  expect(field().value).toBe('12');
  expect(select).toHaveBeenCalledTimes(3);
  const edits = () => sent.filter((value) => typeof value === 'number').length;
  type('13');
  enter();
  expect(edits()).toBe(5);
  // Some browsers report the change only now. Enter may have put it to use.
  field().dispatchEvent(new Event('change'));
  field().blur();
  expect(edits()).toBe(5);
  draw(7, 1);
  expect(field().value).toBe('7');
  expect(select).toHaveBeenCalledTimes(4);
  select.mockRestore();
});

test('a removed field sends nothing more', () => {
  const { field, view, sent } = mounted();
  const el = field();
  el.focus();
  el.value = 'x';
  view.destroy();
  for (const type of ['input', 'compositionend', 'blur', 'change'])
    el.dispatchEvent(new Event(type));
  expect(sent).toEqual([]);
});

test('an undone text is told beside the field once it was left, not while it is typed', () => {
  const { type, draw, field, host, sent } = mounted({ text: '5' });
  const undone = () => ({
    rejection: { code: 'constraint' as const, index: 0, item: 0, revision: 1 },
  });
  const note = () =>
    host.querySelector('.tp-answer-ui__notice[data-shown]')?.textContent;
  field().focus();
  type('-');
  draw({ text: '5' }, [], undone());
  expect(note()).toBeUndefined();
  field().blur();
  draw({ text: '5', heard: sent.at(-1)?.n }, [], undone());
  expect(note()).toBe("That doesn't work here, so it was undone.");
});
