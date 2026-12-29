import { RenderSpec, type ReactRenderRegistry } from '@threadplane/react/render';

function Itinerary({ stops }: { stops: string[][] }) {
  return stops.map(([time, place]) => (
    <p key={time} className="stop">
      <time>{time}</time> {place}
    </p>
  ));
}

const registry: ReactRenderRegistry = {
  Itinerary: ({ props }) => (
    <Itinerary stops={props['stops'] as string[][]} />
  ),
};

const spec = {
  root: 'morning',
  elements: {
    morning: {
      type: 'Itinerary',
      props: { stops: [['9:00 AM', 'Coffee on Burnside'], ['10:00 AM', 'Powell’s Books']] },
    },
  },
};

export default function App() {
  return <RenderSpec spec={spec} registry={registry} />;
}
