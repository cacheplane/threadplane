import type { Frame } from '../api';

/** A ball one can drag, 20 or more units from the left. */
export const ballFrame = (cx: number, revision = 1): Frame => ({
  revision,
  nodes: [
    {
      type: 'view',
      items: [
        { tag: 'svg', depth: 0, width: 200, height: 100, label: 'Board' },
        { tag: 'circle', depth: 1, cx, cy: 50, r: 8, label: 'Ball', drag: true },
      ],
    },
  ],
});

/**
 * Take hold of the ball and move it 20 units, just after the answer gave a
 * frame of its own and before the page has drawn that one.
 */
export function dragBeforeDrawing(block: Element, give: () => void) {
  const ball = block.querySelector('circle') as SVGElement;
  const host = ball.closest('.primitive-view') as HTMLElement;
  Object.assign(host, {
    setPointerCapture: () => undefined,
    hasPointerCapture: () => false,
  });
  Object.assign(ball.closest('svg') as Element, {
    getScreenCTM: () => ({ inverse: () => ({ a: 1, d: 1 }) }),
  });
  const fire = (type: string, clientX: number, el: Element) =>
    el.dispatchEvent(
      Object.assign(new Event(type, { bubbles: true }), {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX,
        clientY: 50,
      })
    );
  fire('pointerdown', 0, ball);
  give();
  fire('pointermove', 20, host);
  return () => Number(ball.getAttribute('cx'));
}
