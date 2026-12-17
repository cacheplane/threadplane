import { DiscoveryPage } from '../../components/landing/DiscoveryPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'Angular Agent UI with Signals and LangGraph | Threadplane',
  description:
    'Build Angular interfaces for AI agents with signals and dependency injection. Show live plans, register your own components and review agent actions.',
  pathname: '/angular',
  type: 'website',
});

export default function Page() {
  return (
    <DiscoveryPage
      kind="angular"
      title="Build agent UI with Angular."
      intro="Give an agent a place in your existing application. Bind a plan to signals, show tool results in your components and let people review the next action."
      actions={[
        ['Angular quickstart', '/docs/angular/getting-started/quickstart'],
        [
          'Run a planning example',
          '/docs/angular/deep-agents/capabilities/planning?mode=run',
        ],
      ]}
      steps={[
        [
          'Start with signals',
          'Provide an agent in the component tree and read its state with injectAgent(). Start with a simulated response, then connect the adapter for your backend.',
          [
            'Read the agent contract',
            '/docs/angular/langgraph/concepts/agent-contract',
          ],
        ],
        [
          'Show the work',
          'A plan can live beside a conversation. Bind a task list to the latest plan so a person can follow progress without reading every tool call.',
          ['Explore Angular AI chat components', '/chat'],
        ],
        [
          'Use your components',
          'Register the views your application allows. Resolve a dashboard specification against that registry and handle user actions in your own application.',
          [
            'Explore the Angular registry',
            '/docs/angular/render/guides/registry',
          ],
        ],
      ]}
      further={[
        [
          'One agent backend, two frontends',
          '/blog/one-agent-backend-two-frontends',
        ],
        ['Review a proposed action', '/human-in-the-loop'],
        ['Compare LangGraph and AG-UI', '/docs/choosing-an-adapter'],
      ]}
    />
  );
}
