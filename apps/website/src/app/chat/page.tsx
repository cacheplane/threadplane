import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';
import '../../styles/product-chat.css';

export const metadata = createPageMetadata({
  title: 'Chat and conversations for Angular and React | Threadplane',
  description:
    'Add streaming AI chat, tool calls, subagents, and human approvals to Angular and React. Try the MIT-licensed components without a backend.',
  pathname: '/chat',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="chat"
      title="Chat and conversations"
      intro="Stream replies, track subagents and approve actions in Angular or React."
      paper="chat"
      bundle="chat"
      action="Get started"
      setup="Add chat to your app"
      prompt="Build a chat with @threadplane/angular/chat or @threadplane/react/chat to match the app. Start with a fake session and stream two parts of a Lisbon itinerary three seconds apart. Include the install command, session cleanup and a test that presses Stop after the first part and verifies the second part never appears."
    />
  );
}
