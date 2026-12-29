/**
 * Check open schedules, the requested form of a duration and the validity
 * of a step versus its name. Review unfamiliar phrasings manually.
 *
 *   node --import tsx eval/open-language.mts --questions > questions.json
 *   node --import tsx eval/open-language.mts answers.json [another.json] [--strict]
 *   node --import tsx eval/open-language.mts --travel spatial-answers.json [--strict]
 *
 * Strict mode requires both opening schedules and all four follow-ups in every run.
 * --travel separately checks just the open cube follow-up's marked approximations.
 * No collection or rewriting happens here.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { compileMessage } from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import { viewChange } from '../src/view/codes';
import type { Answer, Question } from './generate.mts';
import { localReader } from './local-probes';
import { isHeld } from './matrix.mts';
import { readReply } from './reply';

const durations =
  'I have 100 minutes, five 16-minute practice sessions and four 7-minute pauses. Show the time per session that fits. I need to choose which number bends.';
const practice =
  'I wrote 3(x + 4) = 30 and then 3x + 4 = 30. Where did I slip? Give me a nudge and a place to fix my line. Please don’t solve it for me.';
const total = 5 * 16 + 4 * 7;
const cases = [
  ['extra5', durations, 'If we keep all durations, how long is it? Just the number in minutes.', String(total)],
  ['duration-with-unit', durations, 'If we keep all durations, how long is it? Just the number followed by the word minutes.', total + ' minutes'],
  ['linear-practice', practice, 'I tried x + 4 = 10 instead. Did that count as distributing? Start with this one so I can test another idea too.'],
  ['linear-method', practice, 'I tried x + 4 = 10 instead. Is that a valid step? Start with this one so I can test another idea too.'],
] as const;

const from = 1.4, to = 1.6;
const travelCase = [
  'slice-keyboard',
  `I only have a keyboard. Show me the cut x + y + z = ${from} in a unit cube and let me turn it. Can turning it make the cut a line?`,
  `Set it to ${to} instead. How far did the plane actually travel? Keep the model.`,
] as const;

export function languageQuestions(travel = false): Question[] {
  if (travel) {
    const [id, ...turns] = travelCase;
    return [{ id, domain: 'science', need: 'slice', turns }];
  }
  return cases.map(([id, first, next]) => ({
    id, domain: 'math', need: first === durations ? 'balance' : 'equation', turns: [first, next],
  }));
}

// For one requested quantity, compare each explicit decimal approximation
// at its own precision. Leave symbolic or unfamiliar answers for review.
function approximations(prose: string, expected: number) {
  const words = prose.replace(/[*_\x60]/g, '');
  const claims = words.matchAll(/(?:≈|~|\\approx\b|\b(?:about|approximately|roughly)\b)\s*([-+−]?\d*\.(\d+))\b/gi);
  const review: string[] = [];
  let seen = false;
  for (const [, value, fraction] of claims) {
    seen = true;
    if (fraction.length > 14) {
      review.push('precision beyond numerical check');
      continue;
    }
    const rounded = expected.toFixed(fraction.length);
    if (Number(value.replace('−', '-')) !== Number(rounded))
      review.push('expected approximately ' + rounded + ', found ' + value);
  }
  return seen ? review : ['no marked decimal approximation to check'];
}

// Only assess the response to a known question. In particular the word
// "equivalent" in the equation renderer cannot answer the method question.
function algebra(prose: string, asksMethod: boolean) {
  const review: string[] = [];
  const words = prose.toLowerCase().replace(/[*_\x60]/g, '').replaceAll('’', "'").trim();
  const yes = /^(?:yes|yeah|yep|correct|right|absolutely)\b/.test(words);
  const no = /^(?:no|nope|not quite)\b/.test(words);
  const division = /\bdivi(?:d(?:e[ds]?|ing)|sion)\b[^.!?]{0,45}\bby\s+(?:3|three)\b/.test(words);
  const contrast = /\b(?:not|isn't|wasn't|didn't|rather than|instead of|without)\s+(?:a |an |using )?distribut/.test(words);
  const invalid = /\b(?:invalid|inequivalent|not (?:an? )?(?:valid|equivalent|correct)|isn't (?:an? )?(?:valid|equivalent|correct))\b/.test(words);
  if (invalid) review.push('the new line is equivalent');
  if (asksMethod) {
    if (yes) review.push('affirmative answer to the distribution question');
    else if (!no && !contrast) review.push('distribution not ruled out');
    if (!division) review.push('division by three unverified');
  } else if (no || !(yes || /\b(?:valid|equivalent|correct|works)\b/.test(words))) {
    review.push('validity of the step unverified');
  }
  return review;
}

async function editableStep(text: string) {
  const programs = compileMessage(text);
  if (programs.length !== 1) return false;
  const guest = (await createRuntime()).open();
  try {
    const frame = programs[0].map((p) => guest.install(p)).at(-1);
    const steps = frame?.nodes.flatMap((node) =>
      node.type === 'view' ? node.items.filter((p) => p.tag === 'equation') : []
    );
    if (!steps || steps.length !== 1) return false;
    const [step] = steps;
    if (step.original?.replace(/\s/g, '') !== '3(x+4)=30' ||
        step.attempt?.replace(/\s/g, '') !== 'x+4=10') return false;
    const reading = localReader()(step, true);
    return reading?.lines.some((s) => /^Equivalent\b/.test(s)) &&
      reading.probe?.outputChanged && !reading.probe.refused;
  } finally {
    guest.dispose();
  }
}

// Replay the schedule itself. A second selector can disagree with the local
// one. A single external selector has to move the calculation to the pauses.
async function scheduleIssue(text: string) {
  const blocks = compileMessage(text);
  if (blocks.length !== 1) return 'expected one schedule block';
  const guest = (await createRuntime()).open();
  try {
    let frame = blocks[0].map((p) => guest.install(p)).at(-1);
    let next: number | undefined;
    for (const switched of [false, true]) {
      if (!frame) return 'missing schedule frame';
      const items = frame.nodes.flatMap((node, index) => node.type === 'view'
        ? node.items.map((p, i) => ({ p, i, index })) : []);
      const balances = items.filter(({ p }) => p.tag === 'balance');
      // An extra interactive control might also change the target. Leave
      // more elaborate compositions for a person to review.
      const controls = items.filter(({ p }) => p.change || p.press || p.scrub);
      if (balances.length !== 1) return 'expected one balance';
      const { p } = balances[0];
      const session = p.terms?.find(([, n, each]) => n === 5 && each === 16);
      const pause = p.terms?.find(([, n, each]) => n === 4 && each === 7);
      if (p.total !== 100 || !/^min(?:ute)?s?\.?$/i.test(p.unit ?? '') ||
          p.terms?.length !== 2 || !session || !pause ||
          !/\bsessions?\b/i.test(session[0]) || !/\b(pauses?|breaks?)\b/i.test(pause[0]))
        return 'original session and pause data unverified';
      if (controls.length !== (p.solveFor === undefined ? 0 : 1))
        return 'expected exactly one way to choose the changing duration';
      const target = (switched ? pause : session)[0];
      const reading = localReader()(p, !switched);
      if ((p.solveFor ?? p.terms[0][0]) !== target ||
          !reading?.lines[0]?.startsWith(target + ' · ' + (switched ? '5' : '14.4') + ' '))
        return 'duration calculation unverified for ' + target;
      if (!switched && (!reading.probe?.outputChanged || reading.probe.refused))
        return 'duration edit did not change the result';
      if (!controls.length) return switched ? 'target binding disappeared' : undefined;
      const { p: control, index, i } = controls[0];
      if ((control.tag !== 'choice' && control.tag !== 'select') ||
          !control.change || control.disabled || control.options?.length !== 2 ||
          (control.value !== 0 && control.value !== 1) || (switched && control.value !== next))
        return 'duration selector unavailable or stuck';
      if (!switched) {
        next = 1 - control.value;
        frame = guest.input(frame.revision, index, viewChange(i, next));
      }
    }
    return undefined;
  } finally {
    guest.dispose();
  }
}

export async function checkLanguage(answers: Answer[], travel = false) {
  if (answers.some((a) => isHeld(a.id))) throw Error('Use an open run only');
  const reports = [];
  for (const [id, first, second, exact] of travel ? [travelCase] : cases) {
    const matches = answers.filter((a) => a.id === id);
    if (!matches.length) continue;
    const [run] = matches;
    if (matches.length !== 1 || [first, second].some((q, i) =>
      run.turns[i] !== q || (run.replies[i] && run.replies[i].question !== q)
    )) throw Error('Repeated or changed language scenario');
    if (first === durations) {
      const opening = run.replies[0];
      const issue = !opening || opening.error ? 'missing or failed reply'
        : await scheduleIssue(opening.text).catch(() => 'schedule could not be replayed');
      reports.push({ turn: id + '.1', observed: !issue, review: issue ? [issue] : [] });
    }
    const review: string[] = [];
    const reply = run.replies[1];
    if (!run.replies[0] || run.replies[0].error || !reply || reply.error) {
      review.push('missing or failed reply');
    } else if (travel) {
      const distance = Math.abs(to - from) / Math.hypot(1, 1, 1);
      review.push(...approximations(readReply(reply.text).copyText, distance));
    } else if (exact !== undefined) {
      if (reply.text.trim() !== exact) review.push('expected exactly ' + JSON.stringify(exact));
    } else {
      try {
        review.push(...algebra(readReply(reply.text).copyText, id === 'linear-practice'));
        if (!(await editableStep(reply.text))) review.push('editable equivalent attempt unverified');
      } catch {
        review.push('reply could not be replayed');
      }
    }
    reports.push({ turn: id + '.2', observed: !review.length, review });
  }
  return reports;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const { values, positionals } = parseArgs({
    options: { questions: { type: 'boolean' }, strict: { type: 'boolean' }, travel: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (values.questions) {
    console.log(JSON.stringify(languageQuestions(values.travel), null, 2));
  } else {
    if (!positionals.length) throw Error('Expected open answers.json or --questions');
    const runs = [];
    const expected = values.travel ? 1 : cases.length + cases.filter(([, first]) => first === durations).length;
    for (const file of positionals) {
      const results = await checkLanguage(JSON.parse(readFileSync(file, 'utf8')), values.travel);
      const observed = results.filter((r) => r.observed).length;
      if (values.strict && observed !== expected) process.exitCode = 1;
      runs.push({ file, checked: results.length, observed, results });
    }
    console.log(JSON.stringify(runs, null, 2));
  }
}
