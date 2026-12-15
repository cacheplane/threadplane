import { DiscoveryPage } from '../../components/landing/DiscoveryPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'React Agent UI for LangGraph and AG-UI | Threadplane',
  description:
    'Build React interfaces for AI agents. Explore app-owned sessions, generated dashboards, streaming tool results and human approval with the React source build.',
  pathname: '/react',
  type: 'website',
});

export default function Page() {
  return (
    <DiscoveryPage
      kind="react"
      title="Build agent UI with React."
      intro="Connect your React components to a running agent. Observe a session with useAgent, render a dashboard or pause for review. The experimental SDK builds from source."
      actions={[
        ['React quickstart', '/docs/react/getting-started/quickstart'],
        ['Run a dashboard', '/docs/react/ag-ui/guides/json-render?mode=run'],
      ]}
      steps={[
        [
          'Own the session',
          'Create one session for the active thread. Your application controls when to submit and dispose. The hook gives your components a snapshot to render.',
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
