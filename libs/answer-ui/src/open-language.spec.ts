import { expect, test } from 'vitest';
import { isHeld } from '../eval/matrix.mjs';
import { checkLanguage, languageQuestions } from '../eval/open-language.mjs';

function answer(id: string, text: string, opening = 'Earlier answer.') {
  const q = languageQuestions().find((q) => q.id === id);
  if (!q) throw Error('Unknown question');
  return {
    ...q,
    replies: q.turns.map((question, i) => ({
      question, text: i ? text : opening, ms: 0, marks: [],
    })),
  };
}

function practice(prose: string, attempt = 'x + 4 = 10') {
  return prose + '\n\n```answer-ui-v1\nfunction Answer() {\n' +
    '  return <equation original="3(x+4)=30" attempt="' + attempt + '" />\n}\n```';
}

test('the unit request changes what counts as a complete reply', async () => {
  const replies = async (text: string) =>
    (await checkLanguage([answer('extra5', text), answer('duration-with-unit', text)]))
      .filter((r) => r.turn.endsWith('.2'));
  expect((await replies('108 minutes')).map((r) => r.observed)).toEqual([false, true]);
  expect((await replies(' 108\n')).map((r) => r.observed)).toEqual([true, false]);
  for (const text of ['107', '108.', '**108**', '108\nThat fits.'])
    expect((await replies(text)).some((r) => r.observed)).toBe(false);
});

test('plane travel uses the normal length and checks every claimed rounding in prose', async () => {
  expect(languageQuestions()).toHaveLength(4);
  const [q] = languageQuestions(true);
  expect(q.id).toBe('slice-keyboard');
  async function review(text: string) {
    const replies = q.turns.map((question, i) => ({
      question, text: i ? text : 'The cut stays a hexagon.', ms: 0, marks: [],
    }));
    const [result] = await checkLanguage([{ ...q, replies }], true);
    expect(result.turn).toBe('slice-keyboard.2');
    return result.review;
  }
  expect(await review('0.2/√3 ≈ **0.1414 cube lengths**.')).toEqual([
    expect.stringContaining('0.1155'),
  ]);
  expect(await review('From 1.4 to 1.6, travel ≈ 0.1155 units.')).toEqual([]);
  expect(await review('About 0.12, or approximately 0.11547.')).toEqual([]);
  expect(await review('≈ 0.1155, also ≈ 0.11550')).toHaveLength(1);
  expect(await review('0.2/√3 exactly.')).toHaveLength(1);
});

const schedule = (control = '', target = '', terms = '[["Session",5,16],["Break",4,7]]') =>
  '14.4 minutes per session.\n\n```answer-ui-v1\nfunction Answer() {\n' +
  '  const [part, setPart] = useState("Session")\n' +
  '  return (<stack>' + control + '<balance total={100} unit="min" ' + target +
  ' terms={' + terms + '} /></stack>)\n}\n```';
const picker = '<choice label="Adjust" options={["Session","Break"]} value={part} onChange={setPart} />';

test('the opening schedule has a working balance and one way to choose a duration', async () => {
  for (const opening of [schedule(), schedule(picker, 'solveFor={part}'),
    schedule(picker.replace('choice', 'select'), 'solveFor={part}')]) {
    const results = await checkLanguage([
      answer('extra5', '108', opening), answer('duration-with-unit', '108 minutes', opening),
    ]);
    expect(results.map((r) => r.turn)).toEqual(['extra5.1', 'extra5.2', 'duration-with-unit.1', 'duration-with-unit.2']);
    expect(results.flatMap((r) => r.review)).toEqual([]);
  }
}, 20_000);

test('a correct follow-up cannot mask a duplicate, stuck switch or wrong opening data', async () => {
  for (const opening of [
    '14.4 minutes', schedule(picker), schedule('', 'solveFor="Session"'),
    schedule(picker, 'solveFor="Session"'), schedule(picker.replace('/>', 'disabled={true} />'), 'solveFor={part}'),
    schedule('<button onPress={() => setPart("Break")}>Adjust break</button>' + picker, 'solveFor={part}'),
    schedule('', '', '[["Session",5,12],["Break",4,7]]'),
    schedule('', '', '[["Break",4,7],["Session",5,16]]'),
  ]) {
    const results = await checkLanguage([answer('extra5', '108', opening)]);
    expect(results.map((r) => r.observed), opening).toEqual([false, true]);
  }
}, 20_000);

test('the same correct equation can answer two different yes/no questions', async () => {
  const text = practice('**Yes**, it’s a valid step—but it’s **dividing both sides by 3**, not distributing.');
  const [method, valid] = await checkLanguage([
    answer('linear-practice', text), answer('linear-method', text),
  ]);
  expect(method.review).toEqual(['affirmative answer to the distribution question']);
  expect(valid.observed).toBe(true);
  const no = practice('No. You divided both sides by 3, which is an equivalent step.');
  const results = await checkLanguage([answer('linear-practice', no), answer('linear-method', no)]);
  expect(results.map((r) => r.observed)).toEqual([true, false]);
}, 20_000);

test('neither a good block alone nor a correct explanation with an old attempt suffices', async () => {
  const words = 'That’s a valid step, but it divides both sides by 3 rather than distributing.';
  for (const [text, expected] of [
    [practice(words), true],
    [practice('It is equivalent.'), false],
    [practice('No. Dividing both sides by 3 is invalid.'), false],
    [practice(words, '3x + 4 = 30'), false],
    [words, false],
    [practice('', 'x + 4 = 10'), false],
  ] as const) {
    const [result] = await checkLanguage([answer('linear-practice', text)]);
    expect(result.observed, text).toBe(expected);
  }
}, 20_000);

test('reject mixed, changed and repeated runs and report missing follow-ups', async () => {
  const open = answer('extra5', '108');
  const held = { ...open, id: 'synthetic-scenario-0', get replies(): never { throw Error('read a reply'); } };
  expect(isHeld(held.id)).toBe(true);
  expect(languageQuestions().some((q) => isHeld(q.id))).toBe(false);
  await expect(checkLanguage([open, held])).rejects.toThrow('open run only');
  await expect(checkLanguage([open, open])).rejects.toThrow('Repeated or changed');
  const changed = answer('extra5', '108');
  changed.replies[0].question = 'Different starting numbers';
  await expect(checkLanguage([changed])).rejects.toThrow('Repeated or changed');
  open.replies.pop();
  expect((await checkLanguage([open])).find((r) => r.turn === 'extra5.2')?.observed).toBe(false);
});
