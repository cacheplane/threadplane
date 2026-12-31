import { DiagramEdge } from './DiagramEdge';
import { DiagramFrame } from './DiagramFrame';
import { DiagramNode } from './DiagramNode';

export function AnswerMessageFlow({
  framework,
}: {
  framework: 'angular' | 'react';
}) {
  const slug = 'answer-message-' + framework;
  const chat = framework === 'angular' ? '<chat>' : '<Chat>';
  return (
    <DiagramFrame
      slug={slug}
      viewWidth={352}
      viewHeight={314}
      title="From Markdown to a live control"
      label="Chat splits the assistant reply into Markdown and a block. A QuickJS worker evaluates the block and returns a view. Slider changes go back to the worker without another model call."
    >
      <DiagramNode
        x={12}
        y={12}
        w={278}
        h={56}
        title="Assistant message"
        titleStyle="sans"
        meta="Markdown + answer-ui-v1 + Markdown"
      />
      <DiagramEdge d="M151 68 V86" arrow slug={slug} />
      <DiagramNode
        x={12}
        y={90}
        w={278}
        h={56}
        title={chat}
        meta="Split the reply into ordered parts"
      />
      <DiagramEdge d="M151 146 V164" arrow slug={slug} />
      <DiagramNode
        x={12}
        y={168}
        w={278}
        h={56}
        title="QuickJS worker"
        titleStyle="sans"
        meta="Run Answer() and return a view"
      />
      <DiagramEdge d="M151 224 V242" arrow slug={slug} />
      <DiagramNode
        x={12}
        y={246}
        w={278}
        h={56}
        title={framework === 'angular' ? 'Angular' : 'React'}
        titleStyle="sans"
        tone="accent"
        meta="Render the slider, meter and total"
      />
      <DiagramEdge d="M290 274 H331 V196 H294" arrow slug={slug} />
      <text
        className="tp-diagram-meta"
        transform="translate(319 235) rotate(-90)"
        textAnchor="middle"
      >
        onChange
      </text>
    </DiagramFrame>
  );
}
