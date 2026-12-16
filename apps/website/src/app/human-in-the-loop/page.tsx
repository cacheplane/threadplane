import { DiscoveryPage } from '../../components/landing/DiscoveryPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'Human-in-the-Loop AI Agent Approvals | Threadplane',
  description:
    'Pause an agent before it acts. Review the proposal, approve or request changes, and resume a LangGraph or AG-UI run in Angular or React.',
  pathname: '/human-in-the-loop',
  type: 'website',
});

export default function Page() {
  return (
    <DiscoveryPage
      kind="approvals"
      title="Keep people in control of agent actions."
      intro="A human-in-the-loop workflow pauses before an agent acts. Show what will change, let a person decide and return the decision to the right run."
      actions={[
        [
          'Angular example',
          '/docs/angular/langgraph/guides/interrupts?mode=run',
        ],
        ['React example', '/docs/react/langgraph/guides/interrupts?mode=run'],
      ]}
      steps={[
        [
          'Pause the run',
          'The backend proposes an action and waits for input. Keep the thread and the pending request together so the response reaches the right operation.',
          ['Compare adapter behavior', '/docs/choosing-an-adapter'],
        ],
        [
          'Review the details',
          'Show the amount, supporting evidence and available choices. Only offer editing if the backend accepts a revision. Enforce permissions on the server.',
          ['Review an AG-UI refund', '/blog/react-ag-ui-approvals'],
        ],
        [
          'Confirm the outcome',
          'Disable duplicate decisions while the response is pending. Show the saved outcome when the backend confirms it. If a request times out, check the run before retrying.',
          ['Handle interrupted work', '/durable-threads'],
        ],
      ]}
      further={[
        ['Approval and audit workflows', '/solutions/compliance'],
        ['Escalation in customer support', '/solutions/customer-support'],
        ['Design an interface beyond chat', '/blog/agent-ui-beyond-chat'],
      ]}
    />
  );
}
