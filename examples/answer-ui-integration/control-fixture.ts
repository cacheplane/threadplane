import { readFileSync } from 'node:fs';
import { revision } from '@threadplane/middleware/answer-ui/receiver';

export const previous = {
  id: 'answer',
  role: 'assistant',
  content: readFileSync(
    'examples/answer-ui-integration/control-worker.md',
    'utf8'
  ).trimEnd(),
} as const;

// Test host records. Each process resolves its own prefix outside the queue.
export function history(worker: string, branch = 'head') {
  const binding = {
    principal: 'reader',
    deployment: 'local',
    worker,
    thread: 'copies',
    branch,
    turn: 'next',
  };
  return {
    binding,
    ancestry: [branch],
    messages: [{ id: 'first', role: 'user', content: 'Show copies' }, previous],
    sources: [
      {
        binding: { ...binding, turn: 'first' },
        message: previous.id,
        revision: revision(previous.content),
        blocks: {
          0: [
            { label: 'Samples', kind: 'number' },
            { label: 'Pack', kind: 'choice', options: ['Single', 'Pair'] },
            { label: 'Proof', kind: 'toggle' },
          ],
        },
      },
    ],
  } as const;
}

export interface Job {
  transport: 'native' | 'agui';
  action: 'sibling' | 'run' | 'cancel' | 'expire-plan' | 'expired';
  packet: Record<string, unknown>;
}
