/**
 * Every value the injectAgent() post's figures show. `scenario.spec.ts` builds
 * a real agent with `provideAgent()` and `injectAgent()`. For the turn, the
 * session underneath is a real `@threadplane/ag-ui` session fed the AG-UI
 * events of the Strands example's booking, so every status comes from the
 * adapter's own projection. For the thread switch, the core test session
 * stands in for the backend. The spec checks that each signal reads exactly
 * what the step lists.
 *
 * The tool result is trimmed to the two fields the figure needs: the example's
 * `decide()` also returns `threadId`, `decisionId` and `reservation`.
 */

export interface MessageRead {
  readonly role: 'user' | 'assistant' | 'tool';
  readonly content: string;
}
export interface ToolCallRead {
  readonly name: string;
  readonly args: { readonly slot: string };
  readonly status: 'running' | 'pending' | 'complete';
}
export interface InterruptRead {
  readonly id: string;
  readonly reason: string;
}
export interface TurnStep {
  /** The code that ran, or what the backend did, as the step's label. */
  readonly label: string;
  readonly kind: 'app' | 'backend';
  readonly status: 'idle' | 'running';
  readonly messages: readonly MessageRead[];
  readonly toolCalls: readonly ToolCallRead[];
  readonly interrupts: readonly InterruptRead[];
  /** What the command's promise has done so far. */
  readonly promise: string;
  readonly announcement: string;
}
export interface ThreadStep {
  readonly label: string;
  readonly kind: 'app' | 'backend';
  readonly threadId: string | null;
  readonly isThreadLoading: boolean;
  readonly sessionEpoch: number;
  readonly messages: readonly MessageRead[];
  readonly announcement: string;
}

const slot = 'Tuesday 10:00';
const request = 'Reserve Tuesday at 10:00';
const reply = 'Done';
const result = { slot, status: 'booked' } as const;
const user: MessageRead = { role: 'user', content: request };
/** The assistant message that carries the tool call has no text of its own. */
const call: MessageRead = { role: 'assistant', content: '' };
const booked: MessageRead = { role: 'tool', content: JSON.stringify(result) };
const done: MessageRead = { role: 'assistant', content: reply };
const reserve = { name: 'reserve', args: { slot } } as const;
const pause: InterruptRead = { id: 'i1', reason: 'reserve' };

export const injectAgentScenario = {
  example: {
    request,
    slot,
    tool: 'reserve',
    reason: 'reserve',
    reply,
    result,
    toolCallId: 'c1',
    interruptId: 'i1',
  },
  turn: [
    {
      label: 'readonly agent = injectAgent();',
      kind: 'app',
      status: 'idle',
      messages: [],
      toolCalls: [],
      interrupts: [],
      promise: 'none yet',
      announcement: 'Before submit: status is idle and every list is empty.',
    },
    {
      label: "agent.submit('Reserve Tuesday at 10:00')",
      kind: 'app',
      status: 'running',
      messages: [user],
      toolCalls: [],
      interrupts: [],
      promise: 'submit() pending',
      announcement:
        'After submit: status is running and the message is in the list.',
    },
    {
      label: 'The model calls reserve',
      kind: 'backend',
      status: 'running',
      messages: [user, call],
      toolCalls: [{ ...reserve, status: 'running' }],
      interrupts: [],
      promise: 'submit() pending',
      announcement:
        'The model calls reserve: an assistant message holds the call, and the call is running.',
    },
    {
      label: 'reserve pauses for a decision',
      kind: 'backend',
      status: 'idle',
      messages: [user, call],
      toolCalls: [{ ...reserve, status: 'pending' }],
      interrupts: [pause],
      promise: "submit() resolved 'paused'",
      announcement:
        'The run pauses: status is idle, the call is pending, one interrupt waits and submit resolved paused.',
    },
    {
      label:
        "agent.resume([{ interruptId: 'i1', status: 'resolved', value: { approved: true, decisionId: 'c1' } }])",
      kind: 'app',
      status: 'running',
      messages: [user, call],
      toolCalls: [{ ...reserve, status: 'running' }],
      interrupts: [],
      promise: 'resume() pending',
      announcement:
        'After resume: the interrupt is gone, and the status and the call are running again.',
    },
    {
      label: 'reserve books the slot and the model replies',
      kind: 'backend',
      status: 'idle',
      messages: [user, call, booked, done],
      toolCalls: [{ ...reserve, status: 'complete' }],
      interrupts: [],
      promise: "resume() resolved 'success'",
      announcement:
        'The run finishes: the tool result and the reply are in the list, the call is complete and resume resolved success.',
    },
  ] satisfies readonly TurnStep[],
  /** The step the figure opens on, and what a reader without JavaScript sees. */
  turnInitial: 3,
  threads: [
    {
      label: "provideAgent({ threadId: 'thread-a', createSession })",
      kind: 'app',
      threadId: 'thread-a',
      isThreadLoading: false,
      sessionEpoch: 0,
      messages: [user, call, booked, done],
      announcement: 'On thread-a after the booking: four messages, session 0.',
    },
    {
      label: 'agent.switchThread(null)',
      kind: 'app',
      threadId: null,
      isThreadLoading: false,
      sessionEpoch: 1,
      messages: [],
      announcement: 'A new empty thread: no id yet, no messages, session 1.',
    },
    {
      label: "agent.switchThread('thread-a')",
      kind: 'app',
      threadId: 'thread-a',
      isThreadLoading: true,
      sessionEpoch: 2,
      messages: [],
      announcement: 'Back to thread-a: its history is loading, session 2.',
    },
    {
      label: 'The saved history arrives',
      kind: 'backend',
      threadId: 'thread-a',
      isThreadLoading: false,
      sessionEpoch: 2,
      messages: [user, call, booked, done],
      announcement:
        'The history is loaded: the same four messages, still session 2.',
    },
  ] satisfies readonly ThreadStep[],
  threadsInitial: 2,
} as const;
