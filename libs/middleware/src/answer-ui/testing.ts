import { spawnSync } from 'node:child_process';

export interface AnswerUiTurn {
  readonly question: string;
  readonly answer: string;
}

/** Call only the supplied test adapter. Keep the two reviewed strings, never
 * a framework message, callback, provider trace or ambient session state. */
export async function recordAnswerUi(
  questions: readonly string[],
  ask: (question: string) => string | Promise<string>
): Promise<AnswerUiTurn[]> {
  const turns: AnswerUiTurn[] = [];
  for (const question of questions) {
    if (typeof question !== 'string' || !question.trim())
      throw TypeError('Expected question text');
    const answer = await ask(question);
    if (typeof answer !== 'string') throw Error('Expected assistant text');
    turns.push({ question, answer });
  }
  return turns;
}

type Setting = string | boolean | number;

type Check =
  | { render: string }
  | { plain: string }
  | { metric: string; text: string | number }
  | { duration: string; seconds: number }
  | { controlValue: string; value: Setting }
  | { range: string }
  | { newControl: string; allowed: readonly Setting[] }
  | { control: string }
  | { change: Setting }
  | { changed: true }
  | { preserved: true | readonly string[] };

export interface AnswerUiTrajectory {
  ask(question: string): AnswerUiTrajectory;
  followUp(question: string): AnswerUiTrajectory;
  toRender(tag: string): AnswerUiTrajectory;
  toSay(plain: string): AnswerUiTrajectory;
  expectMetric(label: string, value: string | number): AnswerUiTrajectory;
  /** Accept an equivalent elapsed time for a whole number of seconds. */
  expectDuration(label: string, seconds: number): AnswerUiTrajectory;
  expectControlValue(label: string, value: Setting): AnswerUiTrajectory;
  /** Check the previous numeric stops or choice options before any new edit. */
  expectControlRangePreserved(label: string): AnswerUiTrajectory;
  expectNewControlDefault(
    label: string,
    value: Setting | readonly Setting[]
  ): AnswerUiTrajectory;
  withControl(label: string): AnswerUiTrajectory;
  changeTo(value: Setting): AnswerUiTrajectory;
  expectOutputToChange(): AnswerUiTrajectory;
  /** Defaults to all edited fields. Name visible fields to check a subset or untouched siblings. */
  expectControlStatePreserved(labels?: readonly string[]): AnswerUiTrajectory;
  run(): { turns: number; edits: number };
}

/** All actions are local. The compiler and sandbox are supplied by the
 * installed Answer UI command. A replay never dispatches an agent call. */
export function expectAnswerUi(
  turns: readonly AnswerUiTurn[],
  options: { cli?: string } = {}
): AnswerUiTrajectory {
  const rows: { answer: string; checks: Check[] }[] = [];
  function next(question: string, first: boolean) {
    const turn = turns[rows.length];
    if (
      first !== (rows.length === 0) ||
      !question.trim() ||
      !turn ||
      turn.question !== question ||
      typeof turn.answer !== 'string'
    ) {
      throw Error('Unexpected question at turn ' + (rows.length + 1));
    }
    rows.push({ answer: turn.answer, checks: [] });
    return api;
  }
  function add(check: Check) {
    const row = rows.at(-1);
    if (!row) throw Error('Call ask before making assertions');
    row.checks.push(check);
    return api;
  }
  const api: AnswerUiTrajectory = {
    ask: (question: string) => next(question, true),
    followUp: (question: string) => next(question, false),
    toRender: (tag: string) => add({ render: tag }),
    toSay: (plain: string) => add({ plain }),
    expectMetric: (metric: string, value: string | number) =>
      add({ metric, text: value }),
    expectDuration: (duration, seconds) => add({ duration, seconds }),
    expectControlValue: (controlValue, value) => add({ controlValue, value }),
    expectControlRangePreserved: (range) => add({ range }),
    expectNewControlDefault: (newControl, value) =>
      add({
        newControl,
        allowed: typeof value === 'object' ? [...value] : [value],
      }),
    withControl: (control: string) => add({ control }),
    changeTo: (change: string | boolean | number) => add({ change }),
    expectOutputToChange: () => add({ changed: true }),
    expectControlStatePreserved: (labels) => {
      if (labels !== undefined && !Array.isArray(labels))
        throw TypeError('Expected a list of control labels');
      return add({ preserved: labels === undefined ? true : [...labels] });
    },
    run(): { turns: number; edits: number } {
      if (!rows.length || rows.length !== turns.length)
        throw Error('Incomplete Answer UI trajectory');
      const result = spawnSync(
        options.cli ?? 'answer-ui',
        ['test-trajectory', '-'],
        {
          input: JSON.stringify(rows),
          encoding: 'utf8',
          timeout: 30_000,
          maxBuffer: 65536,
        }
      );
      if (result.error)
        throw Error(
          'Cannot run the local answer-ui CLI. Check the installation and timeout.'
        );
      if (result.status !== 0) {
        const detail = result.stderr
          .split('\n')
          .find((line) => line.startsWith('Answer UI turn '));
        throw Error(
          detail ?? 'Invalid Answer UI trajectory or incompatible CLI'
        );
      }
      const report = JSON.parse(result.stdout);
      if (
        report?.turns !== rows.length ||
        !Number.isSafeInteger(report.edits) ||
        report.edits < 0
      )
        throw Error('Invalid Answer UI report');
      return { turns: report.turns, edits: report.edits };
    },
  };
  return api;
}
