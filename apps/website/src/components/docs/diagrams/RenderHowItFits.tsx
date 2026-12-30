import { DiagramFrame } from './DiagramFrame';
import { DiagramNode } from './DiagramNode';
import { DiagramEdge } from './DiagramEdge';
import { DiagramPill } from './DiagramPill';
import { ArrowDown } from 'lucide-react';
import './render-flow.css';

const SLUG = 'render-how-it-fits';

export function RenderHowItFits({
  framework = 'angular',
}: {
  framework?: 'angular' | 'react';
}) {
  const angular = framework === 'angular';
  const renderer = `@threadplane/${framework}/render`;
  return (
    <DiagramFrame
      title="From a spec to a live chart"
      slug={SLUG}
      viewWidth={600}
      viewHeight={306}
      narrow={
        <div className="render-flow">
          <div className="render-flow-sources" data-diagram-node>
            <span>Spec</span>
            <b>elements.trend</b>
            <span>Registry</span>
            <b>BarChart</b>
            <span>Store</span>
            <b>/delays</b>
          </div>
          <ArrowDown aria-hidden="true" size={18} />
          <div className="render-flow-runtime" data-diagram-node>
            <b>{angular ? 'RenderSpecComponent' : 'RenderSpec'}</b>
          </div>
          <ArrowDown aria-hidden="true" size={18} />
          <div data-diagram-node>
            <b>BarChart</b>
            <span>label + values</span>
          </div>
        </div>
      }
      label={`${renderer} connects the trend element to the flight data.`}
      description={`The spec selects the trend element. The registry supplies BarChart and the store supplies the seven daily counts at /delays. The renderer passes the resolved label and values to the ${
        angular ? 'Angular' : 'React'
      } chart.`}
    >
      <DiagramNode
        x={14}
        y={14}
        w={180}
        h={68}
        eyebrow="Registry"
        title="BarChart"
        meta={angular ? 'Angular component' : 'React view'}
      />
      <DiagramNode
        x={210}
        y={14}
        w={180}
        h={68}
        eyebrow="Spec"
        title="elements.trend"
        meta='type: "BarChart"'
        metaStyle="mono"
      />
      <DiagramNode
        x={406}
        y={14}
        w={180}
        h={68}
        eyebrow="Store"
        title="/delays"
        meta="Seven daily counts"
      />
      <DiagramEdge d="M104 82 V154 H158" slug={SLUG} arrow />
      <DiagramEdge d="M300 82 V118" slug={SLUG} arrow />
      <DiagramEdge d="M496 82 V154 H442" slug={SLUG} arrow />
      <DiagramNode
        x={162}
        y={122}
        w={276}
        h={64}
        title={renderer}
        meta={angular ? 'RenderSpecComponent' : 'RenderSpec'}
        metaStyle="mono"
        tone="accent"
        align="middle"
      />
      <DiagramEdge d="M300 186 V204" slug={SLUG} />
      <DiagramPill
        cx={300}
        cy={216}
        w={144}
        label="label + values"
        tone="neutral"
      />
      <DiagramEdge d="M300 228 V242" slug={SLUG} arrow />
      <DiagramNode
        x={162}
        y={246}
        w={276}
        h={46}
        title="BarChart"
        align="middle"
      />
    </DiagramFrame>
  );
}
