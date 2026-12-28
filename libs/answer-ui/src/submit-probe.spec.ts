import { expect, test } from 'vitest';
import { describeAnswers } from '../eval/describe.mjs';

const form = (save: string, extra = '') => `~~~answer-ui-v1
function Answer() {
  const [draft,setDraft] = useState("Base")
  const [title,setTitle] = useState("Base")
  return <stack>
    <input type="text" label="Title" value={draft} maxLength={4} onChange={setDraft} />
    <button onPress={() => ${save}}>Publish</button>
    <metric label="Published" value={title} />
    ${extra}
  </stack>
}
~~~`;

async function run(...texts: string[]) {
  const turns = texts.map(() => 'Try changing the title.');
  const reports = await describeAnswers([{
    id: 'submit', domain: 'programming', need: 'Draft and publish', turns,
    replies: texts.map((text, i) => ({ question: turns[i], text, marks: [], ms: 0 })),
  }]);
  return reports.map(r => r.blocks[0].probes);
}

test('submitting a draft must change more than the text field', async () => {
  const [working, inert, live] = await run(
    form('setTitle(draft)'),
    form('setTitle(title)'),
    form('setTitle(draft)', '<text>{draft}</text>'),
  );
  expect(working.map(p => p.outputChanged)).toEqual([false, false, false, true]);
  expect(working[3].did).toBe('Title → "A ne" then Publish → pressed');
  expect(working[3].now).toContain('metric "Published" = "A ne"');
  expect(inert.map(p => p.outputChanged)).toEqual([false, false, false, false]);
  expect(inert[3].now).toEqual(['text field "Title" = "A ne"']);
  expect(live.map(p => p.outputChanged)).toEqual([true, true, false]);
});

test('the follow-up press requires an unambiguous enabled action', async () => {
  const [multiple, toggle] = await run(
    form('setTitle(draft)', '<button onPress={() => setDraft("Base")}>Reset</button>'),
    form('setTitle(draft)').replace('<button ', '<button pressed={false} '),
  );
  expect(multiple).toHaveLength(4);
  expect(toggle).toHaveLength(3);
  expect([...multiple, ...toggle].every(p => p.outputChanged === false)).toBe(true);
});

test('typing and pressing a button both consume spare edits', async () => {
  const toggle = '<button pressed={false} onPress={() => setDraft("Base")}>Option</button>';
  const [twoLeft, oneLeft] = await run(
    form('setTitle(draft)', toggle.repeat(19)),
    form('setTitle(draft)', toggle.repeat(20)),
  );
  expect(twoLeft).toHaveLength(23);
  expect(twoLeft.at(-1)?.outputChanged).toBe(true);
  expect(oneLeft).toHaveLength(23);
  expect(oneLeft.every(p => p.outputChanged === false)).toBe(true);
});
