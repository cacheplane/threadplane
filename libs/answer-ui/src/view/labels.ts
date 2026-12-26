/** The strings the ready-made renderer shows. English unless replaced. */
export interface AnswerUiLabels {
  /** In place of a block that did not finish. */
  readonly incomplete: string;
  /** In place of a block the compiler or the guest refused. */
  readonly unavailable: string;
  /** The control that compiles and runs the block again. It makes no request. */
  readonly retry: string;
  /**
   * Beside a block of an earlier message, which has not run yet. Only chat
   * shows this and `run`, so chat owns their English text.
   */
  readonly waiting?: string;
  /** The control that runs such a block. */
  readonly run?: string;
  /**
   * In place of a block when a file it needs failed to load. Trying again
   * cannot help, so it asks for a reload.
   */
  readonly unloaded: string;
  /** The control that reloads the page, or calls `options.onReload`. */
  readonly reload: string;
  /** In the placeholder before the first frame. */
  readonly loading: string;
  /**
   * Beside a slider or number field whose new value the answer refused.
   * `{value}` is the number it went back to. An empty text says nothing, here
   * and in the three below.
   */
  readonly wentBack: string;
  /** Beside any other control whose change was refused. */
  readonly undone: string;
  /** The same, when `{other}`, the label of another control, stands in the way. */
  readonly conflict: string;
  /** Something that ran by itself reached a step that cannot be drawn. */
  readonly stopped: string;
}
export const defaultLabels: AnswerUiLabels = Object.freeze({
  incomplete: 'This interactive block did not finish.',
  unavailable: 'This interactive block is unavailable.',
  retry: 'Retry',
  unloaded:
    'Part of this page did not load. Reload the page to use this interactive block.',
  reload: 'Reload page',
  loading: 'Loading interactive block',
  wentBack: "That doesn't work here, so it went back to {value}.",
  undone: "That doesn't work here, so it was undone.",
  conflict: 'This was undone. Change “{other}” first.',
  stopped: "This stopped. Its next step can't be shown.",
});
/** Later sources win. Undefined values are ignored. */
export function mergeLabels(
  ...sources: (Partial<AnswerUiLabels> | undefined)[]
): AnswerUiLabels {
  const labels = { ...defaultLabels };
  for (const source of sources)
    for (const key of Object.keys(defaultLabels) as (keyof AnswerUiLabels)[])
      if (typeof source?.[key] === 'string') labels[key] = source[key];
  return labels;
}
