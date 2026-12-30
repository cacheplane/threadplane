'use client';

import {
  RenderSpec, type ReactRenderRegistry, type RenderSpecData,
} from '@threadplane/react/render';

const registry: ReactRenderRegistry = {
  Stock: ({ props }) => (
    <strong style={{ color: props['available'] ? '#11634e' : '#963c1e' }}>
      {props['available'] ? 'In stock' : 'Sold out'}
    </strong>
  ),
};

const stock: RenderSpecData = {
  root: 'item',
  elements: {
    item: { type: 'Stock', props: { available: true } },
  },
};

export default function App({ spec = stock }: { spec?: RenderSpecData }) {
  return <RenderSpec spec={spec} registry={registry} />;
}
