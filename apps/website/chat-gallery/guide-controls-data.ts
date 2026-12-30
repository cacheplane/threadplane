import { streamingDelivery } from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { trip } from './guide-composition-data';

export const question = 'Where should we eat in Portland?';
export const answer = 'Try the Midtown Beer Garden food carts.';

export function picker(variant: string) {
  if (variant === 'pace') {
    return {
      label: 'Trip pace',
      options: [
        { value: 'easy', label: 'Easy', description: 'One stop a day' },
        { value: 'busy', label: 'Busy', description: 'A full day out' },
      ],
    };
  }
  return {
    label: 'Model',
    options: [
      { value: 'fast', label: 'Fast', description: 'Quick questions' },
      { value: 'careful', label: 'Careful', description: 'Multi-city trips' },
      { value: 'research', label: 'Research', disabled: true },
    ],
  };
}

export function initialState(
  guide: string,
  variant: string
): FakeAgentSessionInit {
  const first = { role: 'user', content: question } as const;
  const streaming = {
    role: 'assistant',
    delivery: streamingDelivery('lunch'),
  } as const;
  if (guide === 'typing-indicator') {
    return {
      status: 'running',
      messages:
        variant === 'waiting'
          ? [first]
          : [first, { ...streaming, content: 'Try' }],
    };
  }
  if (guide !== 'scroll-bubble') return trip;
  const running = variant === 'streaming';
  return {
    status: running ? 'running' : 'idle',
    messages: [
      first,
      { role: 'assistant', content: answer },
      { role: 'user', content: 'What time should we go?' },
      { role: 'assistant', content: 'Hours vary by cart. I’d aim for noon.' },
      { role: 'user', content: 'What’s nearby?' },
      { role: 'assistant', content: 'Walk to **Powell’s Books** after lunch.' },
      { role: 'user', content: 'What should we look for there?' },
      {
        role: 'assistant',
        content:
          'Pick up a store map and find the **Rose Room** for children’s books.',
      },
      { role: 'user', content: 'And after the bookstore?' },
      running
        ? { ...streaming, content: 'Head down to the **waterfront**' }
        : {
            role: 'assistant',
            content:
              'Head down to the **waterfront** for a walk along the Willamette.',
          },
    ],
  };
}
