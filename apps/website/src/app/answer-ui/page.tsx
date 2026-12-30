import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';
import '../../styles/product-answer.css';

export const metadata = createPageMetadata({
  title: 'Intelligent Answer UI for Angular and React | Threadplane',
  description:
    'Render interactive calculations, charts and diagrams in Angular and React chat. Inspect the isolated QuickJS runtime and try the Answer UI primitives.',
  pathname: '/answer-ui',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="answer-ui"
      title="Intelligent Answer UI"
      intro="Your agent writes JSX in Markdown. Readers can change the answer without another model call."
      paper="render"
      bundle="chat"
      action="Get started"
      setup="Add Answer UI to chat"
      prompt="On the server, use createAnswerUi().prepare() and answerUiMessages from @threadplane/middleware/langgraph to prepare the existing model call. Keep the original conversation in graph state. Return a Markdown assistant message with a top-level answer-ui-v1 block. Start with $650 saved toward $2,500. Add a monthly deposit slider from $10 to $300 in $10 steps, starting at $90. Show the whole months remaining, rounded up, without interest or withdrawals. Validate the reply with compileMessage(text) and check that $90 gives 21 months and $150 gives 13."
    />
  );
}
