import '../../styles/product-langgraph.css';
import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'LangGraph for Angular and React | Threadplane',
  description:
    'Build a LangGraph UI in React or Angular. Stream updates, open saved threads and let people review an action before the graph continues.',
  pathname: '/langgraph',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="langgraph"
      title="LangGraph"
      intro="Stream a run, answer an interrupt, or fork a thread from Angular or React."
      paper="angular"
      bundle="render"
      action="Get started"
      setup="Connect your graph"
      prompt="Use @threadplane/langgraph to connect to my docs assistant through /api. Wire the session to a streaming chat. Persist the thread ID for refresh, show pending interrupts, and send each response with its interrupt ID."
    />
  );
}
