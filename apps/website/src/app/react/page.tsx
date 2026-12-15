import { DiscoveryPage } from '../../components/landing/DiscoveryPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'React Agent UI for LangGraph and AG-UI | Threadplane',
  description:
    'Build a React UI for LangGraph or AG-UI. Stream tool results, render a dashboard with your components and ask for approval before issuing a refund.',
  pathname: '/react',
  type: 'website',
});

export default function Page() {
  return (
    <DiscoveryPage
      kind="react"
      title="Build agent UI with React."
      intro="What happens after you send a message? Follow the response as it streams in, render a dashboard and ask for approval before issuing a refund."
      actions={[
        ['React quickstart', '/docs/react/getting-started/quickstart'],
        ['Run a dashboard', '/docs/react/ag-ui/guides/json-render?mode=run'],
      ]}
      steps={[
        [
          'Read the session',
          'Pass a session factory to AgentProvider. Call useAgent() to read the latest snapshot, or pass a session you already own to useAgent(session).',
          [
            'Observe streaming updates',
            '/docs/react/langgraph/guides/streaming',
          ],
        ],
        [
          'Render a dashboard',
          'Let an agent choose a layout from registered views. Your components decide what to draw and how to handle a change in the selected data.',
          ['Explore React render specs', '/docs/react/render/guides/specs'],
        ],
        [
          'Review a decision',
          'Show the amount and recipient of a proposed refund. Bind the choice to the current pause and wait for confirmation before reporting success.',
          [
            'Try a React approval',
            '/docs/react/ag-ui/guides/interrupts?mode=run',
          ],
        ],
      ]}
      further={[
        [
          'Build a React UI for a LangGraph run',
          '/blog/react-langgraph-agent-ui',
        ],
        ['Handle AG-UI approvals in React', '/blog/react-ag-ui-approvals'],
        [
          'Compare Angular and React session ownership',
          '/blog/one-agent-backend-two-frontends',
        ],
      ]}
    />
  );
}
