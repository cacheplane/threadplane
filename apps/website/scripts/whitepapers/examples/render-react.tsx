import { RenderSpec, type ReactRenderRegistry,
  type RenderSpecData } from '@threadplane/react/render';

// The spec can select a view by its registered name.
const registry: ReactRenderRegistry = {
  Text: ({ props }) => <p>{
    typeof props.label === 'string' ? props.label : 'Unavailable'
  }</p>,
};
const spec: RenderSpecData = {
  root: 'greeting',
  elements: {
    greeting: { type: 'Text', props: { label: 'Hello, React.' } },
  },
};

export function GeneratedView() {
  return <RenderSpec spec={spec} registry={registry} />;
}
