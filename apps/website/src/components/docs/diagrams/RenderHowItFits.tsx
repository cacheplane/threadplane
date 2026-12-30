import { DiagramFrame } from './DiagramFrame';
import { DiagramNode } from './DiagramNode';
import { DiagramEdge } from './DiagramEdge';
import { DiagramPill } from './DiagramPill';

const SLUG = 'render-how-it-fits';

export function RenderHowItFits({
  framework = 'angular',
}: {
  framework?: 'angular' | 'react';
}) {
  const name = framework === 'angular' ? 'Angular' : 'React';
  const renderer = `@threadplane/${framework}/render`;
  return (
    <DiagramFrame
      title={`From a JSON spec to your ${name} components`}
      slug={SLUG}
      viewWidth={640}
      viewHeight={280}
      label={`${renderer} turns a JSON spec into ${name} components.`}
      description={`An agent or your app produces the spec. ${renderer} looks up each type in your registry and passes resolved values to your ${name} components. Events call the handlers you register.`}
    >
      <DiagramNode
        x={170}
        y={16}
        w={300}
        h={44}
        title="Agent or application"
        align="middle"
        titleStyle="sans"
        tone="dim"
      />
      <DiagramEdge d="M320 60 V70" slug={SLUG} />
      <DiagramPill cx={320} cy={82} w={90} label="JSON spec" />
      <DiagramEdge d="M320 94 V104" slug={SLUG} arrow />
      <DiagramNode
        x={170}
        y={108}
        w={300}
        h={64}
        title={renderer}
        meta="registry · state store · functions · handlers"
        tone="accent"
      />
      <DiagramEdge d="M320 172 V182" slug={SLUG} />
      <DiagramPill cx={320} cy={194} w={140} label="bindings + events" />
      <DiagramEdge d="M320 206 V216" slug={SLUG} arrow />
      <DiagramNode
        x={170}
        y={220}
        w={300}
        h={44}
        title={`Your ${name} components`}
        align="middle"
        titleStyle="sans"
      />
    </DiagramFrame>
  );
}
