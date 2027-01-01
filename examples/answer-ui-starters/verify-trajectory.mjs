import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// In an installed app use @threadplane/middleware/answer-ui/testing and
// put the local answer-ui command on PATH (as npm run does).
import {
  expectAnswerUi,
  recordAnswerUi,
} from '../../dist/libs/middleware/src/answer-ui/testing.js';

const cli = fileURLToPath(
  new URL('../../dist/libs/answer-ui/cli.js', import.meta.url)
);
const rows = JSON.parse(
  readFileSync(new URL('turns.json', import.meta.url), 'utf8')
);
const questions = rows.map((row) => row.question);
const turns = await recordAnswerUi(
  questions,
  (question) => rows.find((row) => row.question === question).answer
);
assert.deepEqual(Object.keys(turns[0]), ['question', 'answer']);

// The ordinary connection keeps the edit local. Without an explicit seven
// in the next question the fixture still starts at four.
const result = expectAnswerUi(turns, { cli })
  .ask(questions[0])
  .toRender('input')
  .expectMetric('Mugs', 24)
  .withControl('Boxes')
  .changeTo(7)
  .expectOutputToChange()
  .expectMetric('Mugs', 42)
  .followUp(questions[1])
  .expectMetric('Mugs', 26)
  .withControl('Boxes')
  .changeTo(7)
  .expectOutputToChange()
  .expectMetric('Mugs', 44)
  .followUp(questions[2])
  .toSay('44')
  .followUp(questions[3])
  .expectMetric('Mugs', 42)
  .withControl('Boxes')
  .changeTo(8)
  .expectOutputToChange()
  .expectMetric('Mugs', 48)
  .followUp(questions[4])
  .toSay('42')
  .followUp(questions[5])
  .toSay('6')
  .run();
assert.deepEqual(result, { turns: 6, edits: 3 });

// Compare the displayed settings after a local edit. The positive case
// asks for seven explicitly, so it needs no control handoff.
const follow = (second) =>
  expectAnswerUi([turns[0], second], { cli })
    .ask(questions[0])
    .withControl('Boxes')
    .changeTo(7)
    .followUp(second.question)
    .expectControlStatePreserved();
assert.throws(() => follow(turns[1]).run(), /turn 2.*preserved/);
assert.deepEqual(follow(turns[3]).run(), { turns: 2, edits: 1 });
assert.throws(() => expectAnswerUi(turns).ask(questions[1]), /turn 1/);
assert.throws(
  () => expectAnswerUi(turns).ask(questions[0]).run(),
  /Incomplete/
);
console.log(
  'TypeScript checked six turns, three local edits and both follow-up outcomes.'
);
