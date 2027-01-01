import { readFileSync } from 'node:fs';
import { expectAnswerUi } from '@threadplane/middleware/answer-ui/testing';

const rows: { answer: string }[] = JSON.parse(
  readFileSync('trajectory.json', 'utf8')
);
const turns = rows.map(({ answer }, i) => ({ question: String(i), answer }));
const report = expectAnswerUi(turns)
  .ask('0')
  .expectControlValue('Laps', 2)
  .withControl('Laps')
  .changeTo(4)
  .expectOutputToChange()
  .expectDuration('Time', 240)
  .followUp('1')
  .expectControlStatePreserved(['Laps', 'Pace'])
  .expectControlRangePreserved('Laps')
  .expectControlRangePreserved('Pace')
  .expectNewControlDefault('Warmup', [false, true])
  .expectNewControlDefault('Warmup', false)
  .expectDuration('Time', 240)
  .withControl('Warmup')
  .changeTo(true)
  .expectOutputToChange()
  .expectDuration('Time', 255)
  .run();
console.log(JSON.stringify(report));
