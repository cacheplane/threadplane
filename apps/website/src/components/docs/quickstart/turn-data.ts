import { REPLY, tokensForReply } from '../../../lib/quickstart-example';

const chunks = tokensForReply(REPLY);

// Selected snapshots of a new fake session. The spec checks these against
// the SDK so the docs don't have to ship the testing entry point.
const assistant = { count: 2, id: 'fake-assistant-2' };
export const turn = [
  { status: 'idle', count: 1, id: null, text: '' },
  ...chunks.map((_, index) => ({
    ...assistant,
    status: 'running',
    text: chunks.slice(0, index + 1).join(''),
  })),
  { ...assistant, status: 'idle', text: REPLY },
];

export const middle = Math.ceil(chunks.length / 2);

export function describeStep(step: number) {
  if (step === 0) return 'Send adds your question to the conversation.';
  if (step === 1) return 'The session starts a second message for the reply.';
  if (step === chunks.length)
    return 'The last word is on screen. The session is still running.';
  if (step > chunks.length)
    return 'The reply is complete. The session is idle again.';
  return 'Each piece extends the same reply. Its message ID stays the same.';
}
