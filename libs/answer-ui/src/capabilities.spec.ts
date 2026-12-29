import { describe, expect, test } from 'vitest';
import { messageInstructions } from './compiler-api';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';
import { signatures } from '../server/contract';
import { messageProfile } from '../server/profile';
import { isHeld, loadMatrix } from '../eval/matrix.mjs';

function modeFor(...questions: string[]) {
  return selectedMode(questions);
}

function selectedMode(questions: string[], previousBlock = false) {
  const selected = messageInstructions(questions, { previousBlock });
  return capabilityCatalog.modes.find(mode => selected.endsWith(mode.text))?.name;
}

describe('per-turn instruction selection', () => {
  test('model intent delegates ambiguous cases while preserving explicit constraints', () => {
    const pick = (question: string) => messageInstructions([question], { intent: 'model' });
    expect(pick('Which comparison would show why the result changes?')).toContain('Choose from the latest request');
    expect(pick('Show a standalone interactive calculator. Just the widget.')).toContain('no surrounding words');
    expect(pick('How much flour? Just the number.')).not.toContain('answer-ui-v1');
    expect(pick('Is that a fix?')).toBe(selectInstructions(['Is that a fix?'],
      JSON.parse(JSON.stringify(capabilityCatalog)), { intent: 'model' }));
    const context = {
      intent: 'model', previousBlock: true, previousMessage: 'prior',
      rendered: { message: 'prior', controls: ['choice'], changed: true },
    } as const;
    const history = ['Show how a decorator affects this function.', 'What does this wrapper do?'];
    expect(messageInstructions(history, context)).toContain('Use existing controls');
    expect(messageInstructions(history, { ...context, previousMessage: 'different' })).not.toContain('Use existing controls');
  });

  test('specialized rules distinguish units and data from markup', () => {
    const tools = (text: string) => messageInstructions([text]);
    expect(tools('How much flour if I use 240 g for four?')).not.toContain('svg: {');
    expect(tools('Draw an SVG group with a <g> tag.')).toContain('svg: {');
    expect(tools('Explore emoji UTF-8 byte counts')).toContain('unicode: {');
    expect(tools('How does velocity change on a position-time graph?')).toContain('motion: {');
    expect(tools('Walk through my Python list comparison')).not.toContain('motion: {');
    expect(tools('CSS prefers-reduced-motion')).not.toContain('motion: {');
    expect(tools('Show a <motion> example')).toContain('motion: {');
    expect(tools('Show the call stack as a recursive function returns.')).toContain(signatures.frames);
    expect(tools('Rotate a pyramid and draw its cross section.')).toContain(signatures.solid);
    expect(tools('Which frames would make a solid choice?')).not.toMatch(/(?:frames|solid): \{/);
    expect(capabilityCatalog.core).not.toMatch(/(?:frames|solid): \{/);
    expect(tools('How does a list work? 🐶')).not.toContain('unicode: {');
  });

  test('model guidance distinguishes a tool from an explanation and code for copying', () => {
    const instructions = (question: string) => messageInstructions([question], { intent: 'model' }).split('\n\n').at(-1);
    const explore = instructions('Walk me through the changes to this queue.');
    const tool = instructions('Make me a timing simulator. I want to try different inputs.');
    const code = instructions('Could you write the minimal handler using fetch()?');
    expect(explore).toContain('a finding in Markdown THEN a working ```answer-ui-v1 block');
    expect(tool).toContain('output ONLY a ```answer-ui-v1 block');
    expect(tool).not.toContain('code to copy');
    expect(code).toContain('For code to copy, use only a language fence.');
    expect(explore).not.toContain('Use existing controls');
    expect(instructions('How much flour for 3 batches?')).toContain('For one fixed substitution');
    expect(explore).not.toContain('For one fixed substitution');
    expect(instructions('Just the chart.')).toContain('Start with ```answer-ui-v1');
    expect(modeFor('Just the chart.')).toBe('view');
  });

  test('model guidance swaps a single relevant example without copying the question', () => {
    for (const [q, tag] of [
      ['Inspect the length of 👩‍💻', 'unicode'],
      ['Let me explore displacement from velocity over time', 'motion'],
    ]) {
      const selected = messageInstructions([q], { intent: 'model' });
      expect(selected).toContain('return <' + tag + ' ');
      expect(selected).not.toContain(q);
      expect(selected).not.toContain('label="Side"');
      expect(selected.length).toBeLessThan(messageInstructions([q]).length);
    }
    expect(messageInstructions(['Use Unicode labels on a velocity-time graph'], { intent: 'model' }))
      .toContain('label="Side"');
  });
  test('callers without usable text still get the static contract', () => {
    expect(messageInstructions()).toBe(messageProfile);
    expect(messageInstructions([])).toBe(messageProfile);
    expect(messageInstructions(['cube' + ' '.repeat(8192)])).toBe(messageProfile);
    expect(messageInstructions(['Show a chart', '   '])).toBe(messageProfile);
  });

  test('numeric color formatting is available only when relevant', () => {
    const swatch = messageInstructions(['Let me change the wavelength and see its color.']);
    expect(swatch).toContain('toString(16).padStart(2, "0")');
    expect(messageInstructions(['Let me change the size and see its area.'])).not.toContain('toString(16)');
    expect(messageInstructions(['What is a color? One sentence.'])).not.toContain('toString(16)');
  });

  test.each([
    'Will this work in Node? Yes or no and why.',
    'One sentence for the changelog, please.',
    'Please give me a one line PR title.',
    'Give me a one line PR title for both fixes.',
    'What do we send? Just the raw field, please.',
    'I only need a yes or no and why.',
    'Can you plot the trend? I only need the Python code.',
    'Why is the last record missing? Two lines please.',
    'In one sentence, why keep the request ID?',
    'What does Math.round(2.5) actually return?',
    'If the delay is 20, what value do I get back?',
    'What would lookup(7) return?',
    'Three textures and two sizes in my SQL table. How many rows would a cross join give me?',
    'Is that angle measured from the surface or the normal?',
    'Does our compiler just handle the update now in 2.0?',
    "In ['elm', 'fir', 'elm'], why does indexOf('elm') give 0 when there’s one at 2?",
    'Why does sorting "r2" and "r10" put r10 first?',
    'My table has a blank cell. In a sentence or two, why do the counts disagree?',
  ])('keeps a bounded answer in words for %s', request => {
    expect(modeFor(request)).toBe('plain');
  });

  test.each([
    'Can you plot these observations against time?',
    'Can you put all of those in a table for the wiki?',
    'Just show the corrected plot. Leave gaps for missing values.',
    'Just a little seconds-to-frames converter for my animation. Start at 24 fps.',
    'Only the interactive comparison, please.',
  ])('delivers the requested view on its own for %s', request => {
    expect(modeFor(request)).toBe('view');
  });

  test('demonstrate a new case without overruling an explicit format or a topic change', () => {
    const prior = 'What order do the requests run in?';
    const next = 'Which request wins if they finish together?';
    expect(modeFor('Can you show me how the jobs overlap?')).toBe('demonstrate');
    expect(modeFor(next)).toBe('explore');
    expect(modeFor(prior, next)).toBe('demonstrate');
    expect(modeFor(prior, next + ' Short answer.')).toBe('plain');
    expect(modeFor(prior, 'New topic. ' + next)).toBe('explore');
  });

  test('a delivery instruction can override a request to see how something works', () => {
    expect(selectedMode(['Show the loop.', 'Just give me the code to see how it works.'], true)).toBe('plain');
    expect(modeFor('In version control, what’s the difference between a tag and a branch?')).toBe('clarify');
    expect(modeFor('In Python, what’s the difference? Let me try both.')).not.toBe('clarify');
  });

  test('an alternative method or incremental cost can justify a new example', () => {
    const prior = 'Explain the original implementation.';
    for (const q of [
      'Would breadth first search give the same route?',
      'Is that actually faster than a list or just shorter?',
      'And how much does an index add on top of that?',
    ]) {
      expect(modeFor(prior, q)).toBe('worked');
      expect(modeFor(q)).not.toBe('worked');
      expect(modeFor(prior, q + ' Just the answer.')).toBe('plain');
    }
    expect(modeFor(prior, 'Would it give the same route?')).toBe('clarify');
    expect(modeFor(prior, 'Would the current implementation still give the same route?')).not.toBe('worked');
  });

  test('supplied conditions can change the task without an explicit request for controls', () => {
    expect(modeFor('My list has 12 items but I display 5 at a time. Last page?')).toBe('worked');
    expect(modeFor('I have 24 cards but only 5 slots. Just the number.')).toBe('plain');
    const prior = 'Will the samples fit?';
    const more = 'I have a second set of samples. ';
    expect(modeFor(prior, more + 'If I keep every third one can we fit them?')).toBe('worked');
    expect(modeFor(prior, more + 'Can I keep the same output?')).not.toBe('worked');
    expect(modeFor(prior, more + 'Show the result as a comment.')).not.toBe('worked');
  });

  test('a short edit keeps the requested view until the task changes', () => {
    const prior = 'Can you chart these totals by month?';
    expect(selectedMode([prior, 'Use quarters instead.'], true)).toBe('view');
    expect(selectedMode([prior, 'Use quarters instead.'])).not.toBe('view');
    expect(selectedMode([prior, 'Why did the total change?'], true)).not.toBe('view');
  });

  test.each([
    'Can you graph 2x+1 and 3x-4? Where do they meet?',
    'Can you plot the observations? Give me the Python code.',
    'Can you make a grid responsive without JavaScript?',
    'Can you plot both and explain why they cross?',
    'Can you put these in a table and tell me which row is unusual?',
    'Just the comparison will not do. Walk me through the result.',
    'Can you graph how the two series differ and why?',
    'Should I just plot these or do I need a histogram?',
    'In one sentence, describe the result and let me test other values.',
    'Show a live model and keep each explanation to two lines.',
    'I need one word per box. Let me move them around.',
    'I do not want a one line answer. Explain the rule.',
    'Please add an input box. What does the function print?',
    'For each n from 1 through 100, what does f(n) return?',
    'What does it return? Try both orders.',
    'Put the results in a table. Why does f(3) give 0?',
    'Why does f(7) return 0 and what would f(8) return?',
    'Draw the curve. In a sentence or two, why does it bend?',
    'Build a calculator for f(x). What would f(3) return?',
    'I need a calculator. Why does f(2) return 9?',
    'Show the join. How many rows will it produce?',
    'Can I have a diagram? Is the bearing measured from north?',
    'How can I just replay the call with a different argument?',
    'Why does f(4) return 3? Let me try another number.',
    'Walk through why f(7) gives 0.',
    'Why does f(4) return a different value each time?',
    'In a sentence or two, describe the plot and let me vary x.',
    'What does it print and why? Can I step through it?',
  ])('keeps explanation and controls available for %s', request => {
    expect(['plain', 'view']).not.toContain(modeFor(request));
  });

  test('an existing slider can answer a question about one point', () => {
    const prior = 'Let me move along the graph.';
    const after = (next: string, previousBlock = true) => selectedMode([prior, next], previousBlock);
    expect(modeFor('What height would I read at 8 m?')).toBe('result');
    expect(after('And 8 m?')).toBe('result');
    expect(after('And 8 m?', false)).not.toBe('result');
    expect(after('And 8 m more?')).not.toBe('result');
    expect(after('And 8 m with a chart?')).not.toBe('result');
    expect(after('And 8 m with a new slider?')).not.toBe('result');
  });

  test('a named measurement can be a readout even with a condition', () => {
    expect(modeFor('If I add a sample of 80, what is the median now?')).toBe('result');
    expect(modeFor('At 1 to 5000, how far is 8 cm? I’d like the answer in metres.')).toBe('result');
    expect(modeFor('Red is 1, blue is 2, green is 4. With 3 which lights are on?')).toBe('result');
    expect(modeFor('I walk at 4 km/h. How long would it take to walk 2.5 km?')).toBe('result');
    expect(modeFor('At 4 km/h, how long for 2.5 km? Let me vary the speed.')).not.toBe('result');
    expect(modeFor('Endpoints at (1, 4) and (5, 8). Where’s the midpoint?')).toBe('result');
    expect(modeFor('Where is the midpoint as I drag one end from 5 to 8?')).not.toBe('result');
    expect(modeFor('At 6px per tick, how far should it travel in 12 ticks?')).toBe('result');
    expect(modeFor('At a 40% offset on a 200px track, where will the marker land?')).toBe('result');
    expect(modeFor('At 40%, where will the marker land as I drag the track?')).not.toBe('result');
    expect(modeFor('Sending 8 events. Is the queue length a bug?')).not.toBe('result');
    expect(modeFor('I have 3 machines. How many should I use?')).not.toBe('result');
    expect(modeFor('What if I try 80, what is the median now?')).not.toBe('result');
  });

  test('format changes take precedence over inferred follow-ups and dimensions', () => {
    const prior = 'Compare the effects of spacing.';
    const select = (next: string) => messageInstructions([prior, next], { previousBlock: true });
    expect(select('And in plain text?')).not.toContain('answer-ui-v1');
    expect(select('Can I use this? Please answer without a widget.')).not.toContain('answer-ui-v1');
    expect(select('No equations. Can you sketch how the rays bend?')).toContain('answer-ui-v1');
    expect(select('Explain the idea in plain text, then let me test it.')).toContain('answer-ui-v1');
    expect(modeFor('Can I slide the margins and see how wide 4 columns are?')).toBe('experiment');
  });

  test('an assessment of an existing result can leave the example in place', () => {
    const prior = 'Compare the rainfall measurements.';
    const select = (next: string, previousBlock = true) =>
      messageInstructions([prior, next], { previousBlock });
    for (const question of [
      'Can we conclude it rained on Monday?',
      'Is that misleading?',
      'Give me the SQL for that.',
    ]) {
      expect(select(question)).not.toContain('answer-ui-v1');
      expect(select(question, false)).toContain('answer-ui-v1');
    }
    for (const question of [
      'Is that misleading? Show both samples.',
      'Can we conclude that? Let me try a different threshold.',
      'Give me the query and a chart.',
      'Do I just change the slider?',
      'Is that true for a different sample? Compare the two.',
    ]) expect(select(question)).toContain('answer-ui-v1');
  });

  test('a new operation or change of scale keeps the working example available', () => {
    const select = (prior: string, next: string) =>
      messageInstructions([prior, next], { previousBlock: true });
    expect(select('The answer key disagrees with my heap.', 'Now pop twice.')).toContain('answer-ui-v1');
    expect(select('I need a count for the answer key.', 'Now remove two.')).not.toContain('answer-ui-v1');
    expect(select('Estimate the space required.', 'Compression roughly halves that, right?')).toContain('answer-ui-v1');
    expect(select('Show the prototype chain.', 'Is this just the same syntax?')).toContain('answer-ui-v1');
    expect(select('Estimate the space required.', 'It stays unchanged, right?')).not.toContain('answer-ui-v1');
  });

  test('an applied follow-up can ask for a worked example without naming a tool', () => {
    const prior = 'Why is the order different after the sort?';
    const next = 'How do I fix this for signed values?';
    expect(selectedMode([prior, next], true)).toBe('worked');
    expect(modeFor(prior, next)).not.toBe('worked');
    expect(selectedMode([prior, next + ' Just the code.'], true)).toBe('plain');
    expect(selectedMode([prior, 'How do I see the exit status?'], true)).not.toBe('worked');
  });

  test.each([
    'Can you sketch how events reach the listener?',
    'With [5, 1, 4], what does the heap look like at the end?',
    'Is #777777 text on white accessible?',
  ])('works through supplied data or visual relationships in %s', question => {
    expect(modeFor(question)).toBe('worked');
    expect(modeFor(question + ' One sentence.')).toBe('plain');
  });

  test.each([
    'Can I move a file in Git?',
    'I got 3.14 for pi. Is that correct?',
    'I’m using Node 20.11. Is fetch available?',
    'Can you sketch a polite reply?',
    'What does len([5,6]) return?',
    'What does issue #123456 mean?',
  ])('keeps incidental terms out of worked examples for %s', question => {
    expect(modeFor(question)).not.toBe('worked');
  });

  test('an explicit new request wins over inherited delivery and readout hints', () => {
    const after = (prior: string, next: string) => {
      const text = messageInstructions([prior, next], { previousBlock: true });
      return capabilityCatalog.modes.find(m => text.endsWith(m.text))?.name;
    };
    const tool = 'Give me a calculator on its own.';
    expect(after(tool, 'Now give me the result in words.')).toBe('plain');
    expect(after(tool, 'Now give me the result in one digit.')).toBe('plain');
    expect(after(tool, 'Can I toggle each layer?')).toBe('experiment');
    expect(after('How many crates fit?', 'Make it a chart.')).not.toBe('plain');
    expect(after(tool, 'Is that why the curve never crosses zero?')).toBe('plain');
    expect(modeFor('How many crates fit?', 'Now let me vary the capacity with a slider.')).toBe('experiment');
    expect(modeFor('Which items survived? Just the letters separated by a comma.')).toBe('plain');
    expect(modeFor('For this fixture, what is the total? Just the chart.')).toBe('view');
    expect(modeFor('What is the capital of France?', 'What about Italy?')).toBe('direct');
  });

  test('paired follow-ups select the right format from the same final request', () => {
    const expected = { prose: 'plain', block: 'view', 'prose+block': 'worked' };
    const pairs = loadMatrix().filter(t => t.area === 'conversation-routing' && !isHeld(t.id));
    expect(pairs).toHaveLength(6);
    for (const thread of pairs) {
      const prior = thread.turns[thread.turns.length - 2];
      const last = thread.turns[thread.turns.length - 1];
      const text = messageInstructions(thread.turns.map(t => t.say), {
        previousBlock: prior.ideal.format !== 'prose',
      });
      const mode = capabilityCatalog.modes.find(m => text.endsWith(m.text));
      expect(mode?.name, thread.id).toBe(expected[last.ideal.format]);
    }
  });

  test('a frozen v1 catalog without follow-up rules still uses its original modes', () => {
    const legacy = JSON.parse(JSON.stringify(capabilityCatalog));
    delete legacy.followUp;
    const turns = ['I need the calculator on its own.', 'Make it 16 instead.'];
    expect(selectInstructions(turns, legacy, { previousBlock: true })).toBe(selectInstructions(turns, legacy));
    expect(selectInstructions(turns, legacy)).not.toContain('no surrounding words');
  });

  test('the same correction can revise a view, a calculation or a worked example', () => {
    const select = (last: string, block = true) =>
      messageInstructions([last, 'Make it 16 instead.'], { previousBlock: block });
    const mode = (text: string) => capabilityCatalog.modes.find(m => text.endsWith(m.text))?.name;
    expect(mode(select('I need the calculator on its own.'))).toBe('view');
    expect(mode(select('I need the calculator on its own.', false))).not.toBe('view');
    expect(mode(select('Can I vary the size and see the new total?'))).toBe('worked');
    expect(select('How many seats are left?')).not.toContain('answer-ui-v1');
  });

  test('a readout needs a previous example', () => {
    const turns = ['Compare these cases.', 'So x stays unchanged?'];
    expect(messageInstructions(turns)).toContain('answer-ui-v1');
    expect(messageInstructions(turns, { previousBlock: true })).not.toContain('answer-ui-v1');
    expect(messageInstructions([turns[0], '', turns[1]], { previousBlock: true })).toContain('answer-ui-v1');
    expect(messageInstructions([turns[1]], { previousBlock: true })).toContain('answer-ui-v1');
  });

  test('a topic change drops stale tools and keeps them out of the next answer', () => {
    const topic = 'Show me a cube.';
    const reset = 'New topic: how is a promise scheduled?';
    const follow = 'Let me walk through that.';
    expect(messageInstructions([topic, reset])).toBe(messageInstructions([reset]));
    expect(messageInstructions([topic, reset, follow])).toBe(messageInstructions([reset, follow]));
    expect(messageInstructions([topic, 'What does "new topic" mean here?'])).toContain('slice: {');
  });

  test('explicit format changes win over a previous example', () => {
    const last = 'I need a chart by itself.';
    const options = { previousBlock: true };
    expect(messageInstructions([last, 'Now use 12. Just the number.'], options)).not.toContain('answer-ui-v1');
    expect(messageInstructions([last, 'Just the tool.'], options)).toContain('no surrounding words');
    expect(messageInstructions([last, 'Why does it work?'], options)).not.toContain('no surrounding words');
  });

  test('an explicit delivery request wins over the subject and measurements', () => {
    expect(modeFor('Can I get a standalone version of this graph for my slide?')).toBe('view');
    expect(modeFor('What does a standalone application mean here?')).not.toBe('view');
    expect(modeFor('Compare 6 and 12. Just the answer.')).toBe('plain');
    expect(modeFor('How many metres are in 2 km? Just the chart.')).toBe('view');
  });

  test('distinguishes one fixed result from a change to explore', () => {
    expect(modeFor('For a 50 cm board and a 2 cm gap, how wide is each of 4 strips?')).toBe('result');
    expect(modeFor('48 squares. Largest rectangle I can make? Whole numbers only.')).toBe('result');
    expect(modeFor('How wide is the box if I change the padding to 16px?')).not.toBe('result');
    expect(modeFor('48 photos, 6 per page. How many pages?')).toBe('result');
    expect(modeFor('Volume is 5 L, mass is 10 kg. What’s its density? Round to two digits.')).toBe('result');
    expect(modeFor("What's the difference between a row and a column?")).not.toBe('result');
    expect(modeFor('Can I change the page size and see how many pages I need?')).toBe('experiment');
    expect(modeFor('Which is larger, 3/8 or 5/12?')).toBe('worked');
    expect(modeFor('A bag has three red and two blue chips. What fraction are red?')).toBe('result');
    expect(modeFor('Four records, two bytes each. How many bytes do I need?')).toBe('result');
    expect(modeFor('What if I vary the width?')).not.toBe('result');
    expect(modeFor('What if we use 12 columns now?')).toBe('worked');
    expect(modeFor('What if we use 12 columns now? Just the number.')).toBe('plain');
  });

  test('rendering examples can explain how their JSX differs from React', () => {
    const selected = messageInstructions(['Why does React show 0 for count && <Item/>?']);
    expect(selected).toContain('zero');
    expect(selected).toContain('<text>');
    expect(messageInstructions(['React components. Just the code.'])).not.toContain('answer-ui-v1');
  });

  test('a request for no explanation does not turn plain copy into a widget', () => {
    expect(modeFor('I want an explanation, not just the chart.')).not.toBe('view');
    expect(modeFor('Show me more than just the number.')).not.toBe('plain');
    expect(modeFor('How many minutes? Just the number.\n')).toBe('plain');
    expect(modeFor('Give me a subject line, no explanation.')).not.toBe('view');
    expect(modeFor('Show just the diagram.')).toBe('view');
    expect(modeFor('Return only the number.')).toBe('plain');
    expect(modeFor('A slider from 5px to 20px. Just the chart.')).toBe('view');
  });

  test.each([
    'I don’t want just the code.',
    'Don’t reply with just the number. Explain how you got it.',
    'I need more than just the letters separated by a comma.',
    'Explain the reason instead of just the answer.',
    'Just a table won’t do. Explain the difference.',
    'Rewrite “Give me just a table.” to sound more polite.',
    'Please show the code only on the last frame of the replay.',
    'Draw a chart and explain it in one sentence.',
    'Build a live edit demo where I can swap two words.',
    'Why does my dashboard show only a chart?',
  ])('does not force a format for a qualifier or quoted request in %s', question => {
    expect(['plain', 'view']).not.toContain(modeFor(question));
  });

  test.each([
    ['Compare both ways, but only change the speed.', 'worked'],
    ['Walk me through the order of these callbacks.', 'worked'],
    ['What if I split the jobs across 4 workers?', 'worked'],
    ['Does it still work?', 'clarify'],
    ['  Does it still work?\r\n', 'clarify'],
    ['What did they use before?', 'clarify'],
    ['Give me two short sentences.', 'plain'],
    ['Just the expression please.', 'plain'],
    ['Just\u00a0the number.', 'plain'],
    ['Compare the two functions. Just the chart please.', 'view'],
    ['Walk me through it. Short answer.', 'plain'],
  ])('selects a single delivery rule for %s', (question, name) => {
    expect(modeFor(question)).toBe(name);
  });

  test('a direct follow-up does not inherit the previous decision', () => {
    const earlier = 'Compare the run orders of two async tasks.';
    const later = 'Does it still work?';
    expect(modeFor(earlier)).toBe('worked');
    expect(modeFor(earlier, later)).toBe('clarify');
    expect(modeFor(earlier, later, 'Let me try both orders.')).toBe('experiment');
    expect(modeFor(earlier, 'What is a stack trace?')).not.toBe('worked');
    expect(modeFor(earlier, 'Let me know if it works.')).not.toBe('worked');
    expect(modeFor('Let me rephrase. Is the list sorted?')).not.toBe('worked');
    expect(modeFor('What does compare() return in Java?')).not.toBe('worked');
  });

  test.each([
    'No diagram. Let me edit the numbers and see the total.',
    'Build a checklist and keep each label under 10 words.',
    'I want an interactive graph with no table.',
    'Show the text only on the last step of an interactive replay.',
    'Show the code only on the last step of the replay.',
  ])('partial constraints keep the interactive contract for %s', request => {
    expect(messageInstructions([request])).toContain('answer-ui-v1');
  });

  test.each([
    ['Compare these two traces.', 'traces'],
    ['Where did these runs first differ? old@1 and new@2', 'traces'],
    ['Let me check 2x + 1 = 13.', 'equation'],
    ['Help me compare 1/4 with 2/7.', 'strip'],
    ['Map the data flow as a graph.', 'graph'],
  ])('matches %s', (request, tool) => {
    expect(messageInstructions([request])).toContain(tool + ': {');
  });

  test('a window component does not suggest navigation', () => {
    expect(messageInstructions(['Build a demo of the window component.'])).not.toContain('runway: {');
  });

  test('all signatures remain reachable after a catalog round trip', () => {
    const snapshot = JSON.parse(JSON.stringify(capabilityCatalog));
    // Ambiguous names like g and motion require a tag outside their usual subject.
    const questions = [Object.keys(signatures).map(name => '<' + name + '>').join(' ')];
    const all = selectInstructions(questions, snapshot);
    expect(all).toBe(messageInstructions(questions));
    for (const key of Object.keys(signatures))
      expect(all).toContain(key + ':');
    expect(all.length).toBeLessThan(messageProfile.length * 0.6);
  });

  test('a direct request can leave the previous tool behind', () => {
    const history = ['Draw a circle and let me move its centre.'];
    const sketch = messageInstructions(history);
    expect(sketch).toContain('circle: Fill');
    expect(sketch).not.toContain('runway: {');
    const short = messageInstructions([...history, 'One sentence, no diagram.']);
    expect(short).not.toContain('answer-ui-v1');
    expect(short.length).toBeLessThan(1200);
  });

  test('earlier user topics keep relevant tools available without determining the format', () => {
    const earlier = 'What is the section through a unit cube? One sentence.';
    const revised = messageInstructions([earlier, 'Let me move the plane instead.']);
    expect(revised).toContain('slice: {');
    expect(revised).toContain('answer-ui-v1');
    expect(messageInstructions([earlier, 'A', 'B', 'Translate this.'])).not.toContain('slice: {');
  });

  test('only trusted text can enter instructions and the common path stays small', () => {
    const marker = 'PRIVATE_OBJECT_356131668';
    const request = 'How does the runtime change as I double the array length? ' + marker;
    const selected = messageInstructions([request]);
    expect(selected).toContain('cells: {');
    expect(selected).not.toContain(marker);
    expect(selected).not.toContain('runway: {');
    expect(selected).not.toContain('regions: {');
    expect(selected.length).toBeLessThan(messageProfile.length / 2);
    expect(messageInstructions(['cube' + ' '.repeat(8192) + request])).toBe(selected);
  });
});
