import { expect, test } from 'vitest';
import {
  compareWords,
  figuresIn,
  repeatedLines,
  repetition,
  restated,
  shownFigures,
  withoutPrograms,
  type Shown,
} from '../eval/agreement';

const values = (text: string) => figuresIn(text).map((f) => f.value);
const shown = (...items: object[]): Shown[] =>
  shownFigures({ nodes: [{ items }] });
const metric = (label: string, text: string) => ({
  tag: 'metric',
  label,
  text,
});
const verdicts = (
  words: string,
  frame: Shown[],
  more: Partial<Parameters<typeof compareWords>[0]> = {}
) =>
  compareWords({ words, shown: frame, questions: [], source: '', ...more })
    .filter((f) => f.verdict === 'differs' || f.verdict === 'elsewhere')
    .map((f) => `${f.verdict} ${f.text}`);

test('reads figures however they are written', () => {
  expect(
    values('It costs £1,240.50, or 1.2 million yen, or 17,250 € in all.')
  ).toEqual([1240.5, 1200000, 17250]);
  expect(values('Take 12.5% off a 45k budget.')).toEqual([12.5, 45000]);
  const [money, share, length] = figuresIn('Pay **$40**, 7% and 12.5 cm.');
  expect([money.kind, share.kind, length.kind]).toEqual(['$', '%', 'cm']);
  // A word that starts like a month is still a unit.
  expect(values('She got 40 marks and 12 decimals.')).toEqual([40, 12]);
  // Two amounts of time that belong together are one.
  expect(values('It takes 2 hours 30 minutes.')).toEqual([2.5]);
});

test('leaves out what is not a result', () => {
  for (const text of [
    'Between 1914 and 1918, on 3 May 2021.',
    'It opened in 1987 and closed in 2004.',
    'Aim for 35–45% or $52–$58, or from 20 to 30 cm.',
    'Allow between 14.5 and 16.5 kg.',
    'Meet at 10:45, scale 1:400, use 3/4 of it.',
    '1. First\n2. Second\n## 12.5 things',
    'Run `take(12.5)`, paint it #20AA75, see A4 and v2.75.',
    '```js\nconst rate = 12.5;\n```',
  ])
    expect(values(text), text).toEqual([]);
});

test('a figure agrees when rounding explains it', () => {
  const frame = shown(
    metric('Freight paid', '$47,861'),
    metric('Share', '18.46%')
  );
  for (const words of [
    'You pay $47,861 in freight.',
    'You pay $48,000 in freight, a share of 18.5%.',
    'You pay about $47.9k in freight, roughly 18% of it.',
    'You pay just under $48,000 in freight.',
  ])
    expect(verdicts(words, frame), words).toEqual([]);
});

test('a figure differs when no rounding explains it', () => {
  const frame = shown(metric('Freight paid', '$47,861'));
  expect(verdicts('You pay roughly $46,000 in freight.', frame)).toEqual([
    'differs $46,000',
  ]);
  expect(verdicts('You pay $49,000 in freight.', frame)).toEqual([
    'differs $49,000',
  ]);
});

test('reads short scales and rates wherever they stand', () => {
  expect(
    values('It costs £5m in all, then $2.5B, then $1.2M over time.')
  ).toEqual([5e6, 2.5e9, 1.2e6]);
  // Without a currency, "m" is a length.
  expect(figuresIn('The rope is 5m')[0]).toMatchObject({ value: 5, kind: 'm' });
  expect(values('Pay $3,002/month at €0.29/kWh for 3/4 of it.')).toEqual([
    3002, 0.29,
  ]);
  const frame = shown({ tag: 'text', text: 'Scheduled rent: $3002/month' });
  expect(verdicts('The rent is about $3,002 a month.', frame)).toEqual([]);
  expect(verdicts('The scheduled rent is $2,900 a month.', frame)).toEqual([
    'differs $2,900',
  ]);
});

test('a change is not held against the amount it changes', () => {
  const frame = shown(metric('Monthly payment', '$310'));
  for (const words of [
    'A bigger deposit cuts the monthly payment by $40.',
    'A bigger deposit makes the monthly payment $40 lower.',
    'A bigger deposit makes the monthly payment about $40 a month less.',
  ])
    expect(verdicts(words, frame), words).toEqual([]);
  for (const words of [
    'The monthly payment is $710.',
    'The monthly payment of $710 is less than most.',
    'The monthly payment is $710, less than most.',
    'You clear it by paying $710 as the monthly payment.',
  ])
    expect(verdicts(words, frame), words).toEqual(['differs $710']);
  const saving = shown(metric('Cheaper over ten years', 'Van by $1,386'));
  expect(verdicts('The van is $4,750 cheaper over ten years.', saving)).toEqual(
    ['differs $4,750 cheaper']
  );
});

test('Celsius and Fahrenheit are never compared', () => {
  const frame = shown(metric('Oven temperature', '205 °F'));
  expect(verdicts('Set the oven temperature to 180 °C.', frame)).toEqual([]);
  expect(verdicts('Set the oven temperature to 180 °F.', frame)).toEqual([
    'differs 180 °F',
  ]);
});

test('two numbers without a unit are never held against each other', () => {
  const frame = shown(metric('Average score', '7.42'));
  expect(verdicts('The average score is 7.9.', frame)).toEqual([]);
});

test('units and percentages are not mixed up', () => {
  const frame = shown(metric('Fuel saved', '31%'));
  // Another kind of amount near the same number says nothing.
  expect(verdicts('It costs $33 in fuel.', frame)).toEqual([]);
  expect(verdicts('It saves 33% of the fuel.', frame)).toEqual(['differs 33%']);
});

test('given figures, facts and simple sums raise no alarm', () => {
  const frame = shown(
    metric('Printing cost', '$1,840.00'),
    metric('Copying cost', '$1,260.00')
  );
  const more = {
    questions: ['We have $1,500 for printing.'],
    source: 'const paper = 1620',
  };
  for (const words of [
    'Your $1,500 for printing is not enough.',
    'It assumes paper costs $1,620 of the printing cost.',
    'Copying saves $580 on the cost.',
    'Together they cost $3,100.',
    'A small press weighs 480 kg.',
  ])
    expect(verdicts(words, frame, more), words).toEqual([]);
});

test('a figure for another setting is told apart from a wrong one', () => {
  const frame = shown(
    {
      tag: 'input',
      type: 'range',
      label: 'Copies',
      value: 30,
      display: '30 copies',
    },
    metric('Price for each copy', '$8.40')
  );
  const at20 = shown(metric('Price for each copy', '$9.75'));
  const at = (figure: { context: string }) =>
    figure.context.includes('20') ? [at20] : [];
  // The start is stated too, so the second figure is a comparison.
  expect(
    verdicts('Each copy costs $8.40. At 20 copies it costs $9.75.', frame, {
      at,
    })
  ).toEqual([]);
  // Nothing says what the example opens with.
  expect(
    verdicts('At 20 copies, each copy costs $9.75.', frame, { at })
  ).toEqual(['elsewhere $9.75']);
});

test('the rows of a table may list other settings', () => {
  const frame = shown(metric('Price for each copy', '$8.40'));
  const at = () => [shown(metric('Price for each copy', '$9.75'))];
  expect(verdicts('| 20 copies | $9.75 |', frame, { at })).toEqual([]);
  expect(verdicts('20 copies: $9.75', frame, { at })).toEqual([
    'elsewhere $9.75',
  ]);
});

test('"about" allows more, but only for the thing it is said of', () => {
  const frame = shown(metric('Freight paid', '$47,861'));
  const says = (words: string) =>
    compareWords({ words, shown: frame, questions: [], source: '' })[0].verdict;
  expect(says('You pay about $47,000 in freight.')).toBe('agrees');
  expect(says('You pay $47,000 in freight.')).toBe('differs');
  expect(says('The van is worth about $47,000.')).toBe('unshown');
});

test('a sum of figures already said or shown is no mismatch', () => {
  // Only the first half can be made from what is on screen.
  const frame = shown(
    metric('Paint cost', '$200'),
    metric('Brush cost', '$30')
  );
  expect(verdicts('Both cost $230.', frame)).toEqual([]);
  expect(
    verdicts('Tape is $7 and glue is $18, so extras cost $25.', frame)
  ).toEqual([]);
  expect(verdicts('Brushes cost $25.', frame)).toEqual(['differs $25']);
});

test('a start the words announce is the start on screen', () => {
  const frame = shown({
    tag: 'input',
    type: 'range',
    label: 'Speed',
    value: 60,
    display: '60 km/h',
  });
  const more = { questions: ['Is 80 km/h much worse?'] };
  expect(verdicts('The example starts at 60 km/h.', frame, more)).toEqual([]);
  expect(verdicts('The example starts at 80 km/h.', frame, more)).toEqual([
    'differs 80 km/h',
  ]);
});

test('charts and tables count as shown', () => {
  const frame = shown(
    {
      tag: 'chart',
      label: 'Water used',
      unit: 'L',
      labels: ['Bath'],
      series: [['', [152.4]]],
    },
    { tag: 'table', head: ['Way', 'Water'], rows: [['Shower', '61 L']] }
  );
  expect(
    verdicts('A bath takes 152 L and a shower 61 L of water.', frame)
  ).toEqual([]);
  expect(verdicts('A bath takes 165 L of water.', frame)).toEqual([
    'differs 165 L',
  ]);
});

test('a comparison with an earlier reply is no mismatch', () => {
  const frame = shown(metric('Water used', '4,150 L'));
  const words = 'You would use 4,150 L of water, 730 L less than before.';
  const near = shown(
    metric('Water used', '4,150 L'),
    metric('Water saved', '800 L')
  );
  expect(
    verdicts(words, frame, { earlier: ['It takes 4,880 L of water.'] })
  ).toEqual([]);
  expect(verdicts('It saves 730 L of water.', near)).toEqual(['differs 730 L']);
  expect(
    verdicts('It takes 4,150 L, so 730 L of water is saved.', near, {
      earlier: ['It takes 4,880 L of water.'],
    })
  ).toEqual([]);
});

test('sees when a reply says the same thing in other words', () => {
  const first =
    'Assume a constant oven temperature and a full tray. Thin biscuits brown quickly at the edges.';
  expect(
    restated(
      first,
      'This assumes the oven temperature stays constant with a full tray.'
    )
  ).toBe(1);
  expect(
    restated(first, 'Butter spreads less when the dough is chilled overnight.')
  ).toBe(0);
});

test('measures how much of a reply was said before', () => {
  const first =
    'Soaking the beans shortens cooking because water reaches the middle sooner. Salt them late.';
  expect(repetition(first, first)).toBe(1);
  expect(
    repetition(first, 'A pressure cooker makes all of that unnecessary.')
  ).toBe(0);
  const half = repetition(
    first,
    'Soaking the beans shortens cooking because water reaches the middle sooner. Now a new remark follows with other words entirely.'
  );
  expect(half).toBeGreaterThan(0.3);
  expect(half).toBeLessThan(0.7);
});

test('reads the words and the programs of a reply apart', () => {
  const program = 'const price = 12.5\nreturn <stack />';
  const reply = `Pay $9.\n\n\`\`\`answer-ui-v1\n${program}\n\`\`\`\n\nThen $7.`;
  expect(withoutPrograms(reply)).not.toContain('price');
  expect(values(withoutPrograms(reply))).toEqual([9, 7]);
  // A reply that was cut off inside a program has no words after it.
  expect(values(withoutPrograms(reply.slice(0, -14)))).toEqual([9]);
  expect(repeatedLines(program, program)).toBe(1);
  expect(repeatedLines(program, 'const price = 12.5\nconst width = 3')).toBe(
    0.5
  );
  expect(repeatedLines(program, 'const width = 3')).toBe(0);
});
