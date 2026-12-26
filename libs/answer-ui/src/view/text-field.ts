import type { TextEdit, ViewItem } from '../api.js';
import { longest, mergeText, roomIn } from './text.js';

/** Fields that hold something the reader has not finished. */
export const drafts = new WeakSet<HTMLInputElement>();

interface Field {
  item: ViewItem;
  send: (edit: Omit<TextEdit, 'item' | 'label'>) => void;
  /** What the page last sent or drew here: where the next edit begins. */
  held: string;
  /** The last edit, zero before the first, and whether it was the last word. */
  sent: number;
  done: boolean;
  /** Enter was pressed, and the page has yet to show what it did. */
  entered: boolean;
  /** Characters are being put together, by a keyboard for another script. */
  composing: boolean;
  live: boolean;
}
const fields = new WeakMap<HTMLInputElement, Field>();
// Across all fields, so that a frame from before a field was rebuilt, or
// drawn by another view, never answers an edit it does not know.
let count = 0;

/** Enter, and not the one that takes a suggestion or ends a composition. */
export const isEnter = (e: KeyboardEvent) =>
  e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && !e.repeat;

const answered = ({ item, sent }: Field) => (item.heard ?? 0) >= sent;

/** Replace the text and leave the caret between the same characters. */
function write(input: HTMLInputElement, field: Field, text: string) {
  const { value, selectionStart, selectionEnd } = input;
  if (value !== text) {
    const place = (at: number | null) =>
      at !== null && text.endsWith(value.slice(at))
        ? text.length - value.length + at
        : Math.min(at ?? 0, text.length);
    input.value = text;
    // Elsewhere it could take the focus.
    if (input.matches(':focus'))
      input.setSelectionRange(place(selectionStart), place(selectionEnd));
  }
  field.held = input.value;
}

/**
 * Show the text of the answer once it answers all that was typed. Until then
 * the field is ahead, and a frame that is behind must not take letters back.
 */
function settle(input: HTMLInputElement, field: Field) {
  if (field.composing) return;
  const { heard, text = '' } = field.item;
  if (answered(field) || (heard === undefined && !drafts.has(input))) {
    write(input, field, text);
    // From here on every frame is about what the field shows.
    drafts.delete(input);
    field.sent = 0;
    field.entered = false;
  }
}

function send(field: Field, edit: Omit<TextEdit, 'item' | 'label' | 'n'>) {
  field.sent = ++count;
  field.done = !!edit.enter;
  field.send({ ...edit, n: count });
}

function changed(input: HTMLInputElement, field: Field) {
  // After an Enter the text it was for is probably about to go.
  const room = field.entered ? longest : roomIn(field.item);
  if (!field.composing) {
    const { text, caret } = mergeText(field.held, input.value, field.held, room);
    if (text !== input.value) {
      input.value = text;
      input.setSelectionRange(caret, caret);
    }
  }
  const text = input.value;
  // Spelling a word out can take more letters than the word.
  if (text === field.held || text.length > room) return;
  drafts.add(input);
  const from = field.held;
  field.held = text;
  send(field, { text, from });
}

/** The person is done with this text. If it is refused the last one returns. */
function finish(input: HTMLInputElement, field: Field) {
  drafts.delete(input);
  if (answered(field) || field.done) return;
  field.done = true;
  // It is still the last edit, so what answers that one answers this.
  const { held, sent } = field;
  field.send({ text: held, from: held, final: true, n: sent });
}

function start(input: HTMLInputElement, field: Field) {
  // It is a guess, a name or a word of the person's own. Nothing may correct
  // it, underline it, fill it in or offer to keep it.
  for (const [name, value] of [
    ['autocomplete', 'off'],
    ['autocapitalize', 'off'],
    ['autocorrect', 'off'],
    ['spellcheck', 'false'],
    // Password managers that do not go by `autocomplete`.
    ['data-1p-ignore', ''],
    ['data-bwignore', ''],
    ['data-lpignore', 'true'],
    ['data-form-type', 'other'],
    // The person decides which way it reads.
    ['dir', 'auto'],
  ])
    input.setAttribute(name, value);
  input.addEventListener('compositionstart', () => (field.composing = true));
  input.addEventListener('compositionend', () => {
    field.composing = false;
    if (!field.live) return;
    changed(input, field);
    settle(input, field);
  });
}

/** Draw one text field into an input of the page. */
export function drawText(
  input: HTMLInputElement,
  item: ViewItem,
  sender: Field['send']
) {
  let field = fields.get(input);
  if (!field) {
    field = {
      item,
      send: sender,
      held: '',
      sent: 0,
      done: true,
      entered: false,
      composing: false,
      live: true,
    };
    fields.set(input, field);
    start(input, field);
  }
  const own = field;
  own.item = item;
  own.send = sender;
  input.oninput = () => changed(input, own);
  input.onblur = () => finish(input, own);
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' || own.composing || e.keyCode === 229) return;
    // Never the submit of a form this page may be in.
    e.preventDefault();
    if (!own.item.enter || !isEnter(e)) return;
    finish(input, own);
    send(own, { enter: true });
    own.entered = true;
  };
  if (input.disabled) {
    drafts.delete(input);
    own.sent = 0;
  }
  settle(input, own);
}

/** The field that had the focus was built again. Go on where the person was. */
export function resumeText(input: HTMLInputElement, old: HTMLInputElement) {
  const [field, was] = [fields.get(input), fields.get(old)];
  if (!field || !was || input.disabled) return;
  const { held, sent, done, entered } = was;
  if (!answered({ ...field, sent })) {
    input.value = held;
    Object.assign(field, { held, sent, done, entered });
    if (drafts.has(old)) drafts.add(input);
  }
  if (input.value === old.value)
    input.setSelectionRange(old.selectionStart, old.selectionEnd);
}

/** It left the page. Some browsers still end a composition or an edit in it. */
export function retireText(input: HTMLInputElement) {
  const field = fields.get(input);
  if (field) field.live = false;
}
