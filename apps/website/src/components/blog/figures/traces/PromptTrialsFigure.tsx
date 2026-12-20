import { Figure } from '../Figure';
import { TrialGrid, type TrialOutcome } from '../TrialGrid';
import { tracesScenario as s } from './scenario';

function cells(total: number, misses: number, miss: TrialOutcome): TrialOutcome[] {
  return Array.from({ length: total }, (_, index) => (index < misses ? miss : 'pass'));
}

interface PromptTrials {
  ambiguous: { total: number; searchedTooEarly: number };
  clear: { total: number; askedUnnecessarily: number };
}

function row(label: string, trials: PromptTrials) {
  return {
    label,
    cells: [
      ...cells(trials.ambiguous.total, trials.ambiguous.searchedTooEarly, 'early'),
      ...cells(trials.clear.total, trials.clear.askedUnnecessarily, 'asked'),
    ],
  };
}

/** Figure 4 of the traces post: the same score, different failures. */
export function PromptTrialsFigure() {
  return (
    <Figure number={4} caption="Both prompts pass 18 of 20, but they fail in opposite ways.">
      <TrialGrid
        rows={[row('Original prompt', s.trials.original), row('Revised prompt', s.trials.revised)]}
        groups={[
          { label: 'Ambiguous trips', size: s.trials.original.ambiguous.total },
          { label: 'Clear trips', size: s.trials.original.clear.total },
        ]}
        legend={{
          pass: 'Passed',
          early: 'Searched too early (ambiguous trips)',
          asked: 'Asked unnecessarily (clear trips)',
        }}
        note="Illustrative results"
      />
    </Figure>
  );
}
