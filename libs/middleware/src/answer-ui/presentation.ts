import type { catalog } from './catalog.generated.js';

export const controlActions = ['direct', 'reuse', 'extend', 'replace'] as const;
export type Surface = keyof typeof catalog.controls.descriptions;

/** A local presentation suggestion, independent of capability selection. */
export type AnswerUiPresentation = 'example' | (typeof controlActions)[number];

// eslint-disable-next-line no-control-regex -- Match Python's four additional whitespace separators.
const nonblank = /[^\s\u001c-\u001f\u0085]/u;

/**
 * Only the host's verified replay supplies a surface. An ordinary planner can
 * propose a new example but cannot claim existing controls. Keep no free text.
 */
export function controlAction(
  value: unknown,
  surface?: Surface
): AnswerUiPresentation | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return;
  if (Reflect.ownKeys(value).length !== (surface ? 3 : 2)) return;
  // Inspect only own data fields, without evaluating accessors.
  const field = (key: string): unknown =>
    Object.getOwnPropertyDescriptor(value, key)?.value;
  const change = field('change');
  const observe = field('observe');
  const action = field('action');
  if (surface && action === 'direct')
    return change === null && observe === null ? 'direct' : undefined;
  if (
    typeof change !== 'string' ||
    !nonblank.test(change) ||
    typeof observe !== 'string' ||
    !nonblank.test(observe)
  )
    return;
  if (!surface) return 'example';
  return controlActions.find((known) => known === action);
}
