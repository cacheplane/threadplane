'use client';
import type { CSSProperties } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { combinedScores, NO, trajectoryScenario as s, YES } from './scenario';

const VIEWS = [
  ...s.questions.map((question) => ({
    ...question,
    ends: ['No', 'Yes'] as const,
    scores: s.groups.map((group) => group.scores[question.id]),
  })),
  {
    id: 'combined',
    ...s.combined,
    ends: ['Fine', 'Guessed'] as const,
    scores: s.groups.map(combinedScores),
  },
];

/** "14 yes", "3 yes, 4 no": every answer in a row, so the dots are never the only way to read it. */
export function countAnswers(scores: readonly number[], [low, high]: readonly [string, string]): string {
  const yes = scores.filter((score) => score >= YES).length;
  const no = scores.filter((score) => score <= NO).length;
  const parts: [number, string][] = [
    [yes, high],
    [scores.length - yes - no, 'unsure'],
    [no, low],
  ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, name]) => `${count} ${name.toLowerCase()}`)
    .join(', ');
}

const LANES = 5;

/** Stacks close scores in lanes, then in columns toward the middle, so no dot hides another. */
function placeDots(scores: readonly number[]) {
  const stacks = new Map<number, number>();
  return scores.map((score) => {
    const near = Math.round(score * 25);
    const rank = stacks.get(near) ?? 0;
    stacks.set(near, rank + 1);
    const column = Math.floor(rank / LANES);
    return { score, lane: rank % LANES, column: score > 0.5 ? -column : column };
  });
}

/**
 * Figure 2 of the trajectory-model post: the same 39 conversations, scored by
 * four questions and then by the two good ones combined in code.
 */
export function QuestionPickerFigure() {
  const { selected, radioProps } = useRadioGroup(VIEWS.length);
  const view = VIEWS[selected];

  return (
    <Figure
      number={2}
      width="wide"
      caption="Each dot is one conversation. A good question puts every dot in a row at the same end, and two simple questions together find the guesses."
    >
      <div className="blog-trajectory-picker">
        <div className="blog-code-result-cases" role="radiogroup" aria-label="Choose a question">
          {VIEWS.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        <p className="blog-trajectory-question">{view.text}</p>
        <div className="blog-trajectory-rows">
          <p className="blog-trajectory-axis" aria-hidden="true">
            <span>{view.ends[0]}</span>
            <span>{view.ends[1]}</span>
          </p>
          <ul aria-label="The 39 conversations">
            {s.groups.map((group, row) => (
              <li key={group.id}>
                <span className="blog-trajectory-row-label">{group.label}</span>
                <span className="blog-trajectory-track" aria-hidden="true">
                  {placeDots(view.scores[row]).map(({ score, lane, column }, index) => (
                    <span
                      key={index}
                      className="blog-trajectory-dot"
                      data-guessed={group.guessed ? '' : undefined}
                      style={{ '--score': score, '--lane': lane, '--column': column } as CSSProperties}
                    />
                  ))}
                </span>
                <span className="blog-trajectory-count">{countAnswers(view.scores[row], view.ends)}</span>
              </li>
            ))}
          </ul>
          <p className="blog-trajectory-legend" aria-hidden="true">
            <span data-guessed="">The agent guessed</span>
            <span>It didn’t</span>
          </p>
        </div>
        <p className="blog-trajectory-verdict" role="status">
          {view.verdict}
        </p>
      </div>
    </Figure>
  );
}
