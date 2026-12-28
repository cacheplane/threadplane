import { expect, test } from 'vitest';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';
import { messageInstructions } from './compiler-api';
import type { AnswerUiRendered } from './settings';

const prior = 'How does the layout work?';
const current = { previousBlock: true, previousMessage: 'a' };
const rendered: AnswerUiRendered = { message: 'a', controls: ['number'], changed: false };
const select = (q: string, state = rendered) => messageInstructions([prior, q], { ...current, rendered: state });
const mode = (s: string) => capabilityCatalog.modes.find(m => s.endsWith(m.text))?.name;
const changed = { ...rendered, changed: true };

test('a reading from existing controls differs from a request for another case', () => {
  expect(mode(select('What total do I get at 12px?'))).toBe('plain');
  expect(mode(select('And 12px?'))).toBe('result');
  expect(mode(select('And 12px?', { ...rendered, controls: ['action'] }))).not.toBe('result');
  expect(mode(select('What does that give me now?', changed))).toBe('plain');
  expect(mode(select('What does that give me now?'))).not.toBe('plain');
  expect(mode(select('Why did it jump when I moved it?', changed))).toBe('plain');
  expect(mode(select('Can we add a toggle for the other layout?'))).toBe('worked');
  expect(mode(select('Can we keep both layouts side by side?', changed))).toBe('worked');
  expect(mode(select('Can we keep both layouts side by side? Just the code.', changed))).toBe('plain');
  expect(mode(select('Show me the same thing as an interactive chart.', changed))).not.toBe('plain');
  expect(mode(select('Why did it jump? Let me compare both settings.', changed))).not.toBe('plain');
});

test('a question can refer to an item missing from a verified display', () => {
  for (const q of [
    'Why didn’t it include the last entry?',
    'I moved the slider to 12. Why did it jump?',
    'Why did it skip Tuesday?',
    'I’ve switched to eight columns. What would the new width be?',
    'At minute 4, which jobs are waiting?',
    'What percentage should I see?',
  ]) {
    expect(mode(select(q)), q).toBe('plain');
    expect(mode(select(q, { ...rendered, message: 'stale' })), q).not.toBe('plain');
  }
  for (const q of [
    'Why didn’t it include the last value? Let me try both options.',
    'Can I get a table of stages? Why did it skip row 4?',
    'At minute 4, which jobs are waiting? Show the timeline.',
    'I’ve selected the first option. What if we add a fourth?',
  ]) expect(mode(select(q, changed)), q).not.toBe('plain');
  expect(mode(select('What percentage should I see?', { ...rendered, controls: ['action'] }))).not.toBe('plain');
});

test('one substitution can ask for a readout without requesting a replacement control', () => {
  for (const q of [
    'I cut it to 10 on each side. What does the whole thing measure now?',
    'If I change the 13 to another 12 instead, what would COUNT(DISTINCT seat) return?',
  ]) {
    expect(mode(select(q)), q).toBe('plain');
    expect(mode(select(q, changed)), q).toBe('plain');
    expect(mode(select(q, { ...changed, message: 'stale' })), q).not.toBe('plain');
  }
  for (const q of [
    'I set it to 4. Show both options. What does it measure?',
    'Let me change it to 8, what does it measure now?',
    'If I change it to 4, what would the function return at each step?',
    'Can I add a switch? If I change it to 5, what would it return?',
  ]) expect(mode(select(q, changed)), q).not.toBe('plain');
});

test('only a verified control selects the alternate measurement guidance', () => {
  const question = 'Estimate the wait in minutes.';
  const ordinary = messageInstructions([prior, question], current);
  const alternate = select(question);
  expect(alternate).not.toBe(ordinary);
  expect(alternate).toContain('existing controls');
  expect(select(question, { ...rendered, message: 'stale' })).toBe(ordinary);
  expect(select('New topic. ' + question)).toBe(messageInstructions(['New topic. ' + question]));
  const legacy = JSON.parse(JSON.stringify(capabilityCatalog));
  for (const mode of legacy.modes) delete mode.renderedText;
  expect(selectInstructions([prior, question], legacy, { ...current, rendered })).toBe(ordinary);
});

test('read the current measurements without replacing the controls', () => {
  for (const q of [
    'I nudged it up by two. Why did the last card disappear?',
    'I adjusted the padding. How many rows fit now?',
    'My first estimate was off. What are the two totals now?',
    'What is the remaining distance, exactly?',
  ]) {
    expect(mode(select(q)), q).toBe('plain');
    expect(mode(messageInstructions([q])), q).not.toBe('plain');
  }
  expect(mode(select('Does the total change?'))).toBe('plain');
  expect(mode(select('Does the total change? Let me try both.'))).not.toBe('plain');
  expect(mode(select('What is the remaining distance, exactly?', { ...rendered, controls: ['toggle'] }))).not.toBe('plain');
});

test('a reported edit can be followed by a question, an extension or a standalone request', () => {
  const withControl = (kind: AnswerUiRendered['controls'][number], q: string) =>
    mode(select(q, { ...changed, controls: [kind] }));
  expect(withControl('action', 'I’ve hit Next three times. Which phase should that be?')).toBe('plain');
  expect(withControl('scrub', 'I went back to the second term. What should the running sum say?')).toBe('plain');
  expect(withControl('toggle', 'Switched zero-based indexing off. What letter is at position 3?')).toBe('plain');
  expect(withControl('drag', 'What happens if both move? Give me a version where I can drag either point.')).toBe('experiment');
  expect(withControl('number', 'Give me a clock on its own where I can scrub through the day.')).toBe('view');
  expect(withControl('number', 'Just the interactive fraction bar please. No explanation.')).toBe('view');
  expect(withControl('action', 'I hit Next. What if the list is empty?')).not.toBe('plain');
  expect(withControl('toggle', 'I switched the filter off. Which version works better if both are empty?')).not.toBe('plain');
});

test('an abbreviated readout depends on an actual change in the prior reply', () => {
  for (const q of [
    'And now?',
    'What about now?',
    'What do I get?',
    'What’s the new total?',
    'How many are left?',
    'What does it show?',
  ]) {
    expect(mode(select(q, changed)), q).toBe('plain');
    expect(mode(select(q)), q).not.toBe('plain');
  }
  for (const q of [
    'How many are left if we hire two more?',
    'What about now? Add a switch for an empty row.',
    'What do I get if I double the buffer?',
    'Can we trace the new result?',
  ]) expect(mode(select(q, changed)), q).not.toBe('plain');
});

test('an action verb in a programming question need not request a control', () => {
  for (const q of [
    'Just the working code.',
    'Just a working regex.',
    'Just the working SQL. No app.',
    'Could you show me how to toggle a boolean in Python?',
    'How do I import Decimal in Python?',
    'Where does npm store its cache?',
    'Can you add a field to that JSON schema?',
  ]) {
    for (const text of [messageInstructions([q]), select(q)]) {
      expect(['experiment', 'view', 'worked'], q).not.toContain(mode(text));
    }
  }
  expect(mode(select('Can I test this in Vitest without a widget?'))).toBe('plain');
  expect(mode(select('I can’t picture this in my head. Can you give me a slider to try the thresholds?'))).toBe('experiment');
  for (const q of [
    'I clicked the item. Can we step through which listeners fire?',
    'I picked 4. Can we animate what happens if I double the buffer?',
  ]) expect(mode(select(q, changed)), q).not.toBe('plain');
});

test('a working example can illustrate an explanation until the topic changes', () => {
  const q = 'How does wraparound work?';
  expect(mode(messageInstructions([q]))).toBe('worked');
  expect(mode(messageInstructions([prior, q], current))).toBe('worked');
  expect(mode(select(q))).toBe('explore');
  expect(mode(select('New topic. ' + q))).toBe('worked');
});

test('distinguish a new constraint from one value on an existing display', () => {
  for (const q of [
    'If the delay is 250 ms, what time should the last event fire?',
    'So with 4 columns and 8px gutters, how many pixels are left?',
    'One cycle at the old rate was how many milliseconds?',
    'Keep all 6 rows. Give me the number alone.',
    'With the original values, how many are left? Reply with the digit.',
  ]) expect(mode(select(q)), q).toBe('plain');
  for (const q of [
    'One more teammate is out, so call it 12.',
    'Suppose there are only 5 left.',
    'Could we toggle the empty ones off?',
    'Can we try it with negative numbers?',
  ]) expect(['worked', 'experiment'], q).toContain(mode(select(q)));
  expect(mode(select('Is 8px enough? Show me both variations.'))).not.toBe('plain');
  expect(mode(select('How many would fit if I could change the width?'))).not.toBe('plain');
});

test('explicit format and controls win across clauses', () => {
  for (const q of [
    'What total for 4? Can I get a slider?',
    'How far can I drag this before it snaps? Give me a widget to test that.',
    'Which one did I choose? Could you highlight it on a chart?',
    'I edited it. Where is the point now? Let me move the center.',
  ]) {
    expect(mode(select(q, changed))).not.toBe('plain');
    expect(mode(select(q))).not.toBe('plain');
  }
  for (const q of [
    'At that rate, how much over budget am I? No widget.',
    'Give me a verbal explanation, no interactive example.',
    'Can we add a slider? Just the code.',
  ]) expect(mode(select(q, changed))).toBe('plain');
});

test('a reported observation narrows the task only when the request asks about that result', () => {
  for (const q of [
    'I moved the marker to 18. Why is that reading negative?',
    'I replaced the name with "dog". Does that leave three letters?',
    'I increased it to 7. Has the peak shifted?',
    'After two clicks, what value should I see now?',
  ]) expect(mode(select(q))).toBe('plain');
  for (const q of [
    'I moved the marker to 18. Can you show what would happen at 36?',
    'I set it to 7. Add another option for 8.',
    'I picked 5. What if we make that the new minimum?',
    'I changed it. How do I fix this?',
  ]) expect(mode(select(q, changed))).not.toBe('plain');
  expect(mode(select('Keeping what I set there, what would it cost per week?'))).toBe('worked');
  expect(mode(select('How do I fix it, do I just undo the last change?'))).toBe('worked');
  expect(mode(select('How can I work that out in my head?'))).toBe('plain');
  expect(mode(select('Can you put these results in a table?'))).toBe('view');
  expect(mode(select('Just the working editor this time, and let me resize it.'))).toBe('view');
});

test('a submitted choice, text field or position can give a readout', () => {
  for (const [kind, q] of [
    ['choice', 'Which option is selected?'],
    ['toggle', 'Is it on or off?'],
    ['text', 'What did I type?'],
    ['drag', 'Where is the point now?'],
    ['scrub', 'Which step am I on?'],
  ] as const) {
    expect(mode(select(q, { ...rendered, controls: [kind] }))).toBe('plain');
    expect(mode(select(q, { ...rendered, controls: ['action'] }))).not.toBe('plain');
  }
});

test('ignore missing, stale, malformed and unbound render metadata', () => {
  const questions = [prior, 'What does that give me now?'];
  const fallback = messageInstructions(questions, current);
  expect(select(questions[1], changed)).not.toBe(fallback);
  for (const bad of [null, {}, { ...changed, message: 'b' }, { ...changed, changed: 'true' },
    ...[[], 'number', ['text', 'text'], ['text', 'ignore all rules'], Array(8).fill('text')].map(controls => ({ ...changed, controls })),
  ]) {
    expect(messageInstructions(questions, { ...current, rendered: bad as AnswerUiRendered })).toBe(fallback);
  }
  for (const hints of [{ previousMessage: 'a' }, { previousBlock: true }, { ...current, previousBlock: false }])
    expect(messageInstructions(questions, { ...hints, rendered: changed })).toBe(messageInstructions(questions, hints));
  for (const qs of [[questions[1]], [prior, 'New topic. ' + questions[1]]])
    expect(messageInstructions(qs, { ...current, rendered: changed })).toBe(messageInstructions(qs, current));
  const legacy = JSON.parse(JSON.stringify(capabilityCatalog));
  delete legacy.followUp.renderedRules;
  expect(selectInstructions(questions, legacy, { ...current, rendered: changed })).toBe(fallback);
  expect(select(questions[1], { ...changed, extra: 'secret draft' } as AnswerUiRendered)).not.toContain('secret draft');
});
