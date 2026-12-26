import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';
import { validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';

const list = (count: number) =>
  compileAnswerUi(`:::jsx
function Answer() {
const [place, setPlace] = useState("Place 1")
return <stack>
<select label="Place" options={Array.from({length: ${count}}, (_, i) => "Place " + (i + 1))} value={place} onChange={setPlace} />
<text>{"at " + place}</text>
</stack>
}
:::`);

test('a list holds every state or country, but not without end', async () => {
  const engine = await createRuntime();
  const guest = engine.open();
  const install = (count: number) =>
    list(count)
      .map((part) => guest.install(part))
      .at(-1) as Frame;
  const frame = install(256);
  expect(() => validateFrame(frame)).not.toThrow();
  guest.inputMessage(frame.revision, 0, viewChange(0, 255));
  expect(guest.checkpoint().state).toEqual(['Place 256']);
  guest.dispose();
  const other = engine.open();
  expect(() => list(257).forEach((part) => other.install(part))).toThrow();
  other.dispose();
});
