import {
  LibraryLanding,
  type LibraryFeature,
} from '../../components/library/LibraryLanding';
import { ChatStarter } from './ChatStarter';
import { Button } from '../../components/ui/Button';
import { ChatLandingCodeShowcase } from '../../components/landing/chat-landing/ChatLandingCodeShowcase';
import { createPageMetadata } from '../../lib/site-metadata';
import { SECTION_MEDIA } from '../../lib/section-media';
import { buildPanes } from '../../lib/build-panes';
import { getFormPolicy } from '../../lib/growth/form-policy';

const DEMO_HREF = '/docs/angular/chat/guides/generative-ui?mode=run';

export const metadata = createPageMetadata({
  title: 'Angular AI Chat UI for LangGraph and AG-UI | Threadplane',
  description:
    'Add streaming AI chat, tool calls and human approvals to Angular 20–22. Try an MIT-licensed demo without a backend, then connect LangGraph or AG-UI.',
  pathname: '/chat',
  type: 'website',
});

const FEATURES: LibraryFeature[] = [
  {
    id: 'compositions',
    title: 'Start with a conversation.',
    body: 'Put messages, streaming replies, and tool activity in one place. Use a ready-made composition to get the experience into your product.',
    points: [
      'Messages and tool activity together',
      'Streaming and run status',
      'Thread navigation for connected agents',
    ],
    illustration: 'visible',
    takeaway: 'A useful starting point for your real product.',
  },
  {
    id: 'headless',
    title: 'Make it feel like you.',
    body: 'Keep your colors, typography, and interaction patterns. Use the composition or build a custom surface from the same underlying primitives.',
    points: [
      'Theme the conversation surface',
      'Compose your own message and tool views',
      'Keep the agent state connected',
    ],
    illustration: 'components',
    takeaway: 'Your design system gets the final say.',
  },
  {
    id: 'decisions',
    title: 'People have a part to play.',
    body: 'Bring decisions into the conversation. Show tool calls, surface approvals, and give structured output a home alongside the messages.',
    points: [
      'Tool activity with context',
      'Approval surfaces for human decisions',
      'Generative UI through framework integrations',
    ],
    illustration: 'reviewable',
    takeaway: 'A conversation can do more than talk.',
  },
];

export default async function ChatPage() {
  const media = SECTION_MEDIA.libChat;
  const panes = await buildPanes(media, media.video?.url ?? '');
  return (
    <LibraryLanding
      name="Chat"
      slug="chat"
      headline="Angular AI chat UI for your existing app"
      description="Stream replies, show tool progress and let people approve actions in the conversation. Start with a simulated reply, then connect LangGraph or AG-UI."
      heroActions={
        <div className="library-frameworks">
          <Button size="lg" href={DEMO_HREF}>Try the Angular demo</Button>
          <Button size="lg" variant="secondary" href="#chat-starter">View the code</Button>
        </div>
      }
      reactDocs="/docs/react/chat/getting-started/quickstart"
      reactExample="/docs/react/chat/guides/generative-ui"
      angularDocs="/docs/angular/chat/getting-started/introduction"
      features={FEATURES}
      panes={panes}
      code={<ChatLandingCodeShowcase showIntroduction={false} />}
      technicalNote="Follow a tool call from a chat message to a component you register. Try the Angular or React example, then open the code to see how the component receives its data."
      demoHref={DEMO_HREF}
      guideHref="/docs/angular/chat/concepts/primitives-vs-compositions"
      reactGuideHref="/docs/react/chat/concepts/message-model"
      guideLabel="Explore the primitives"
      paper="chat"
      formPolicy={getFormPolicy()}
    >
      <ChatStarter />
    </LibraryLanding>
  );
}
