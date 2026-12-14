import { DiscoveryPage } from '../../components/landing/DiscoveryPage';
import { createPageMetadata } from '../../lib/site-metadata';

export const metadata = createPageMetadata({
  title: 'Durable Threads and Agent Run Recovery | Threadplane',
  description:
    'Keep agent work accessible across sessions. Explore thread history, backend checkpoints and safe recovery in Angular and React with LangGraph.',
  pathname: '/durable-threads',
  type: 'website',
});

export default function Page() {
  return (
    <DiscoveryPage
      kind="threads"
      title="Return to work an agent started."
      intro="A thread connects related runs. A checkpoint records a version of the work. With a backend that saves both, people can reopen a task and see what still needs attention."
      actions={[
        [
          'Angular example',
          '/docs/angular/langgraph/guides/persistence?mode=run',
        ],
        ['React example', '/docs/react/langgraph/guides/persistence?mode=run'],
      ]}
      steps={[
        [
          'Identify the thread',
          'Store the backend thread ID with the task. Before loading history, verify the current person can still access that task. A saved ID alone cannot restore anything.',
          ['Read saved history', '/docs/react/langgraph/guides/persistence'],
        ],
        [
          'Load a checkpoint',
          'Display confirmed progress separately from unsent drafts. Show a pending decision if the run paused. Keep storage, retention and checkpointing in the backend.',
          [
            'Choose a checkpointer',
            '/docs/angular/langgraph/guides/persistence#choosing-a-checkpointer',
          ],
        ],
        [
          'Resolve uncertainty',
          'After a network interruption, check the saved outcome before offering another submission. Loading history and resuming a paused action are two different operations.',
          ['Test recovery after a refresh', '/blog/durable-agent-interfaces'],
        ],
      ]}
      further={[
        ['What is a threadplane?', '/blog/what-is-a-threadplane'],
        ['How human approval works', '/human-in-the-loop'],
        ['Connect a LangGraph backend', '/langgraph'],
      ]}
    />
  );
}
