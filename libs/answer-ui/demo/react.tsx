import { createElement, memo, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { Frame, InputValue } from '../src/api';
import { createNodeView, type NodeView as DomNode } from '../src/view/dom';

type Input = (index: number, value: InputValue) => void;
// One node of a frame. The markup comes from the package's shared DOM
// renderer (src/view), the same one <AnswerUiView> uses. This page keeps its
// own style sheet.
export const NodeView = memo(function NodeView({
  node,
  i,
  input,
}: {
  node: Frame['nodes'][number];
  i: number;
  input: Input;
}) {
  const host = useRef<HTMLElement>(null);
  const view = useRef<DomNode | undefined>(undefined);
  useLayoutEffect(() => {
    if (!host.current) return;
    const created = createNodeView(host.current);
    view.current = created;
    return () => {
      view.current = undefined;
      created.destroy();
    };
  }, []);
  // A new node reference also resets a native draft the guest refused.
  useLayoutEffect(() => view.current?.render(node, i, input), [node, i, input]);
  return createElement('answer-node', { ref: host });
});
// #region mount
export function mount(
  input: Input,
  host: Element | null = document.querySelector('answer-view')
) {
  if (!host) throw Error('Missing answer host');
  const root = createRoot(host);
  return (frame: Frame) =>
    root.render(
      frame.nodes.map((node, i) => (
        <NodeView key={i} node={node} i={i} input={input} />
      ))
    );
}
// #endregion
