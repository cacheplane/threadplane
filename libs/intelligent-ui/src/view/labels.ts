/** The strings the ready-made renderer shows. English unless replaced. */
export interface AnswerLabels {
  /** In place of a block that did not finish. */
  readonly incomplete: string;
  /** In place of a block the compiler or the guest refused. */
  readonly unavailable: string;
  /** The control that compiles and runs the block again. It makes no request. */
  readonly retry: string;
  /** The accessible name of the placeholder before the first frame. */
  readonly loading: string;
}
export const defaultLabels: AnswerLabels = Object.freeze({
  incomplete: 'This interactive block did not finish.',
  unavailable: 'This interactive block is unavailable.',
  retry: 'Retry',
  loading: 'Loading interactive block',
});
/** Later sources win. Undefined values are ignored. */
export function mergeLabels(
  ...sources: (Partial<AnswerLabels> | undefined)[]
): AnswerLabels {
  const labels = { ...defaultLabels };
  for (const source of sources)
    for (const key of Object.keys(defaultLabels) as (keyof AnswerLabels)[])
      if (typeof source?.[key] === 'string') labels[key] = source[key];
  return labels;
}
