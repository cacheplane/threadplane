import { DiagramFrame } from './DiagramFrame';
import { DiagramNode } from './DiagramNode';
import { DiagramEdge } from './DiagramEdge';

export function A2uiMessageFlow({
  framework = 'angular',
}: {
  framework?: 'angular' | 'react';
}) {
  const react = framework === 'react';
  const slug = 'a2ui-flow-' + framework;
  const surface = react ? '<A2uiSurface>' : '<a2ui-surface>';
  return (
    <DiagramFrame
      title="From an assistant message to a form"
      slug={slug}
      viewWidth={320}
      viewHeight={356}
      label={`Chat recognizes the A2UI marker. createA2uiMessageReader reads complete lines, createA2uiSurfaces applies them by surface ID and ${surface} renders the form.`}
    >
      <DiagramNode
        x={10}
        y={14}
        w={300}
        h={64}
        eyebrow={`@threadplane/${framework}/chat`}
        title="---a2ui_JSON---"
        meta={react ? 'Chat calls renderA2ui' : 'Chat loads the A2UI renderer'}
      />
      <DiagramEdge d="M160 78 V98" slug={slug} arrow />
      <DiagramNode
        x={10}
        y={102}
        w={300}
        h={64}
        eyebrow="@threadplane/content/a2ui"
        title="createA2uiMessageReader()"
        meta="Read each complete line"
        tone="accent"
      />
      <DiagramEdge d="M160 166 V186" slug={slug} arrow />
      <DiagramNode
        x={10}
        y={190}
        w={300}
        h={64}
        eyebrow="@threadplane/content/a2ui"
        title="createA2uiSurfaces()"
        meta="Apply the update by surface ID"
      />
      <DiagramEdge d="M160 254 V274" slug={slug} arrow />
      <DiagramNode
        x={10}
        y={278}
        w={300}
        h={64}
        eyebrow={`@threadplane/${framework}/a2ui`}
        title={surface}
        meta="Render the controls from your catalog"
      />
    </DiagramFrame>
  );
}
