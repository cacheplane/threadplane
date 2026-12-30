import { lazy, useEffect, useState } from 'react';
import { createMarkdown } from '@threadplane/content/markdown';
import {
  ChatMessage,
  Reasoning,
  sessionSubagents,
  SubagentCard,
  ToolActivity,
  ToolActivityGroup,
} from '@threadplane/react/chat';
import {
  calls,
  conversation,
  reasoning,
  secondStep,
  specialist,
  type ActivityView,
} from './guide-activity-data';

const AngularActivity = lazy(() => import('./guide-activity-angular'));

const activities = calls.map((call) => ({
  id: call.id,
  name: call.name,
  phase: call.status,
  argumentsText: JSON.stringify(call.args, null, 2),
  resultText: call.status === 'complete' ? String(call.result) : undefined,
}));

function Thought({ variant }: { variant: string }) {
  const [document] = useState(() =>
    createMarkdown({
      generation: 'trip-1',
      phase: variant === 'answered' ? 'complete' : 'streaming',
      content:
        variant === 'steps' ? reasoning + '\n\n' + secondStep : reasoning,
    })
  );
  useEffect(() => () => document.dispose(), [document]);
  return (
    <Reasoning
      snapshot={document.getSnapshot()}
      durationMs={variant === 'answered' ? 4000 : undefined}
      steps={variant === 'steps' ? 2 : 1}
    />
  );
}

function Activity({ guide, variant }: ActivityView) {
  if (guide === 'chat-reasoning') {
    return (
      <>
        <Thought variant={variant} />
        {variant === 'steps' && <ToolActivity activity={activities[0]} />}
      </>
    );
  }
  if (guide === 'chat-subagent-card') {
    const [child] = sessionSubagents([specialist(variant)]);
    return <SubagentCard subagent={child} />;
  }
  return variant === 'grouped' ? (
    <ToolActivityGroup activities={activities} />
  ) : (
    activities.map((call) => <ToolActivity key={call.id} activity={call} />)
  );
}

function ReactActivity(view: ActivityView) {
  const { prompt, reply } = conversation(view);
  return (
    <div className="native react tp-chat">
      <div className="trip-activity">
        <ChatMessage role="user">{prompt}</ChatMessage>
        <ChatMessage role="assistant" prevRole="user">
          <Activity {...view} />
          {reply && <p>{reply}</p>}
        </ChatMessage>
      </div>
    </div>
  );
}

export default function ActivityPreview({
  framework,
  ...view
}: ActivityView & { framework: 'angular' | 'react' }) {
  const Preview = framework === 'angular' ? AngularActivity : ReactActivity;
  return <Preview key={view.guide + view.variant} {...view} />;
}
