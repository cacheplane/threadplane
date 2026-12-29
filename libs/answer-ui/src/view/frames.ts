import type { ViewItem } from '../api.js';
import { markOf } from './part.js';
import { drawSteps } from './steps.js';

type Call = NonNullable<ViewItem['calls']>[number];
const state = (index: number, size: number) =>
  index === size - 1 ? 'Active' : 'Waiting';
const locals = ([, , entries]: Call) =>
  entries
    .map(([name, value]) => name + ' = ' + JSON.stringify(value))
    .join(', ') || 'No locals';

export function describeFrames(p: ViewItem) {
  const calls = p.calls ?? [];
  return [
    p.label ?? 'Call stack',
    ...calls.map(
      ([name, line], i) =>
        `${state(i, calls.length)} · ${name} · Line ${line}${
          i === p.mark ? ' (selected)' : ''
        }`
    ),
    calls.length
      ? locals(calls[markOf(p) ?? calls.length - 1])
      : 'No active calls',
  ].join('\n');
}

/** Selection inspects a caller. It never changes which call is active. */
export function drawFrames(
  el: HTMLElement,
  p: ViewItem,
  select: (i: number) => void,
  off: boolean
) {
  const calls = p.calls ?? [];
  const mark = markOf(p) ?? calls.length - 1;
  // Use the step list's focus retention, arrow navigation and disabled state.
  drawSteps(
    el,
    {
      label: p.label ?? 'Call stack',
      items: calls.map(([name, line], i) => [
        `${name} · ${state(i, calls.length)} · Line ${line}`,
        '',
      ]),
      mark,
      scrub: p.scrub,
    },
    { mark: select },
    {
      disabled: off,
      inspection: calls.length ? locals(calls[mark]) : 'No active calls',
    }
  );
}
