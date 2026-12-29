import { A2uiV1Surface } from '@threadplane/react/a2ui/v1';
import { RenderSpec, type ReactRenderRegistry } from '@threadplane/react/render';
import type { ViewProps } from './workbench-views';

function Itinerary({ stops }: { stops: string[][] }) {
  return stops.map(([time, place]) => (
    <p key={time} className="stop">
      <time>{time}</time> {place}
    </p>
  ));
}

const registry: ReactRenderRegistry = {
  Itinerary: ({ props }) => <Itinerary stops={props['stops'] as string[][]} />,
};

export default function ReactView(props: ViewProps) {
  return (
    <div className="native react">
      {'runtime' in props ? (
        <A2uiV1Surface runtime={props.runtime} surfaceId="visit" />
      ) : (
        <RenderSpec spec={props.spec} registry={registry} />
      )}
    </div>
  );
}
