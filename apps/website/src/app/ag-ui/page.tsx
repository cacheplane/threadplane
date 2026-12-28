import '../../styles/product-ag-ui.css';
import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'AG-UI for Angular and React | Threadplane',
  description:
    'Stream agent events, display tool activity and handle approval requests in React or Angular with an AG-UI-compatible backend.',
  pathname: '/ag-ui',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="ag-ui"
      title="AG-UI"
      intro="Turn AG-UI events into shared state, streaming replies, and tool calls in Angular or React."
      paper="overview"
      bundle="render"
      action="Get started"
      setup="Connect your agent"
      prompt="Connect to my AG-UI endpoint at /agent. Render streaming messages and shared state. Inspect events with session.onRawEvent?.(listener), call the returned unsubscribe function if present, and dispose the session on cleanup."
    />
  );
}
