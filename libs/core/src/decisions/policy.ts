import type { DecisionAnswer } from '../contracts/decision.js';

/**
 * Tolerance for the `lead` comparison, so that `0.7 - 0.5 >= 0.2` holds
 * despite binary floating point. The chosen option is accepted when
 * `p - highestOther >= lead - 1e-9`, at every `lead` value, including the
 * default 0. The Python port uses the same rule and value.
 */
const LEAD_TOLERANCE = 1e-9;

/**
 * A probability the policy helpers act on. Anything that is not a finite
 * number (NaN, an infinity, a string, a boolean, null) is treated as absent,
 * with no coercion, the same as the Python port.
 */
function isProbability(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * The chosen option of a choice answer, or undefined when the policy says
 * nothing fits. Picks the chosen option when its probability is at least
 * `min` (default 0.7) and it leads the highest other option by at least
 * `lead` (default 0). A missing probability, or one that is not a finite
 * number, is never picked, and another option's such probability is ignored.
 */
export function pickOne<T extends string>(
  answer: {
    readonly choice: T;
    readonly probabilities: Readonly<Record<string, number>>;
  },
  options: { readonly min?: number; readonly lead?: number } = {}
): T | undefined {
  const { min = 0.7, lead = 0 } = options;
  // An own property only: a choice such as "constructor" must not find an inherited member.
  const probability: unknown = Object.hasOwn(answer.probabilities, answer.choice)
    ? answer.probabilities[answer.choice]
    : undefined;
  if (!isProbability(probability)) return undefined;
  if (!(probability >= min)) return undefined;
  let highestOther = -Infinity;
  for (const [id, other] of Object.entries(answer.probabilities)) {
    if (id === answer.choice || !isProbability(other)) continue;
    if (other > highestOther) highestOther = other;
  }
  if (highestOther !== -Infinity && probability - highestOther < lead - LEAD_TOLERANCE) {
    return undefined;
  }
  return answer.choice;
}

/**
 * The ids of the yes/no answers whose probability is at least `keep`
 * (default 0.5), most probable first and in declared order among ties,
 * capped at `max` when given (`null` means no maximum). Choice and score
 * answers are ignored; a probability that is not a finite number is never kept.
 */
export function pickMany(
  answers: Readonly<Record<string, DecisionAnswer>>,
  options: { readonly keep?: number; readonly max?: number | null } = {}
): string[] {
  const { keep = 0.5, max } = options;
  const kept: Array<{ id: string; probability: number }> = [];
  for (const [id, answer] of Object.entries(answers)) {
    const probability: unknown = answer.type === 'yesNo' ? answer.probability : undefined;
    if (isProbability(probability) && probability >= keep) {
      kept.push({ id, probability });
    }
  }
  const ids = kept
    .sort((a, b) => b.probability - a.probability)
    .map((entry) => entry.id);
  return max === undefined || max === null ? ids : ids.slice(0, Math.max(0, max));
}

/**
 * `'acted'` at or above `act` (default 0.7), `'suggested'` at or above
 * `suggest` (default 0.3), else `'abstained'`. Anything that is not a
 * finite number (NaN, an infinity, a string, a boolean) abstains.
 */
export function band(
  probability: number,
  options: { readonly act?: number; readonly suggest?: number } = {}
): 'acted' | 'suggested' | 'abstained' {
  const { act = 0.7, suggest = 0.3 } = options;
  if (!isProbability(probability)) return 'abstained';
  if (probability >= act) return 'acted';
  if (probability >= suggest) return 'suggested';
  return 'abstained';
}
