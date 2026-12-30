import {
  completeDelivery,
  type AgentSubagent,
  type ToolCall,
} from '@threadplane/core';

export interface ActivityView {
  guide: string;
  variant: string;
}

export const question =
  'How do I get downtown from PDX? Will I need an umbrella?';
export const answer =
  'Take the MAX Red Line to downtown Portland. Pack an umbrella for the walk from the station.';
export const reasoning =
  'I’ll check the **airport train** and the forecast for the walk downtown.';
export const secondStep =
  'The Red Line goes downtown. I’ll check the forecast near the station.';

const weather = {
  id: 'wx-1',
  name: 'get_weather',
  args: { city: 'Portland, OR' },
} as const;

export function forecast(variant: string): ToolCall {
  switch (variant) {
    case 'running':
      return { ...weather, status: 'running' };
    case 'error':
      return {
        ...weather,
        status: 'error',
        error: 'Forecast request timed out.',
      };
    default:
      return { ...weather, status: 'complete', result: 'Light rain, 54°F' };
  }
}

const train = {
  id: 'rail-1',
  name: 'find_train',
  args: { from: 'PDX', to: 'Downtown' },
} as const;
const route = 'MAX Red Line';

export const calls = [
  { ...train, status: 'complete', result: route },
  forecast('complete'),
] as const satisfies readonly ToolCall[];

export function specialist(variant: string): AgentSubagent {
  const request = {
    id: 'route-1',
    role: 'assistant',
    content: 'Checking trains from the airport.',
    toolCallIds: [train.id],
    delivery: completeDelivery('route-1', 'success'),
  } as const;
  const child = {
    id: 'transit',
    name: 'Transit planner',
    description: 'Find a train from PDX',
    toolCallId: 'task-1',
    messages: [request],
  } as const;
  switch (variant) {
    case 'running':
      return {
        ...child,
        status: 'running',
        toolCalls: [{ ...train, status: 'running' }],
      };
    case 'error':
      return {
        ...child,
        status: 'error',
        error: 'I couldn’t confirm a train from PDX.',
        toolCalls: [
          { ...train, status: 'error', error: 'Schedule unavailable.' },
        ],
      };
    default:
      return {
        ...child,
        status: 'complete',
        toolCalls: [calls[0]],
        messages: [
          request,
          {
            id: 'route-2',
            role: 'assistant',
            content: 'The Red Line runs directly to Pioneer Square.',
            delivery: completeDelivery('route-2', 'success'),
          },
        ],
      };
  }
}

export function conversation({ guide, variant }: ActivityView) {
  if (guide === 'chat-subagent-card') {
    return {
      prompt: 'Can I take the train from PDX?',
      reply:
        variant === 'complete' ? 'Yes. Take the MAX Red Line downtown.' : '',
    };
  }
  if (guide === 'chat-tool-call-card') {
    return {
      prompt: 'Will I need an umbrella in Portland?',
      reply: variant === 'complete' ? 'Yes, expect light rain.' : '',
    };
  }
  return {
    prompt: question,
    reply: guide !== 'chat-reasoning' || variant === 'answered' ? answer : '',
  };
}
