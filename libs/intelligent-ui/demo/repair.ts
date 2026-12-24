import { readLive } from '../src/live';
import type { FollowUpRequest } from '../src/follow-up';
import type { ViewItem } from '../src/api';
import type { Frame, Program } from '../src/protocol';
import { viewChange } from '../src/primitives';

function uniqueInputs(frame: Frame) {
  const entries = new Map<
    string,
    | {
        item: ViewItem;
        position: number;
        index: number;
      }
    | undefined
  >();
  frame.nodes.forEach((node, position) => {
    if (node.type !== 'view') return;
    node.items.forEach((item, index) => {
      if (item.tag !== 'input' || !item.label) return;
      entries.set(
        item.label,
        entries.has(item.label) ? undefined : { item, position, index }
      );
    });
  });
  return entries;
}

// Offer one visible value at a time. A handler can change the other inputs,
// so the next offer has to come from the next published frame.
export function originalInput(before: Frame, after: Frame) {
  const from = uniqueInputs(before);
  for (const [label, entry] of uniqueInputs(after)) {
    const old = from.get(label)?.item;
    if (!old || !entry || entry.item.disabled) continue;
    const { item, position, index } = entry;
    const value = old.value ?? old.checked;
    if (
      old.disabled ||
      old.type !== item.type ||
      old.min !== item.min ||
      old.max !== item.max ||
      (old.step ?? 1) !== (item.step ?? 1) ||
      value === undefined ||
      value === (item.value ?? item.checked)
    )
      continue;
    return {
      label:
        'Use original setting · ' +
        item.label +
        ' = ' +
        (typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value)),
      position,
      action: viewChange(index, value),
    };
  }
  return undefined;
}

export type RepairRequest = {
  prompt: string;
  source: string;
  diagnostic: string;
  followUps: string[];
};
export type Proposal = RepairRequest | FollowUpRequest;

// The first usable frame can still be followed by a compiler error. Keep
// every revision private until both the transport and the guest finish.
export async function previewProposal(
  request: Proposal,
  signal: AbortSignal,
  session: {
    install(program: Program): void;
    whenFrame(revision: number): Promise<void>;
  },
  progress: (message: string) => void
) {
  const followUp = 'question' in request;
  const response = await fetch(
    '/api/intelligent-ui/' + (followUp ? 'follow-up' : 'repair'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify(
        followUp ? request : { ...request, hooks: true, jsx: true }
      ),
    }
  );
  if (!response.ok || !response.body)
    throw Error('Request rejected (' + response.status + ')');
  let source = '';
  let last = 0;
  await readLive(
    response.body,
    (event) => {
      switch (event.type) {
        case 'delta':
          source += event.text;
          break;
        case 'program':
          progress('Checking revision ' + event.program.revision + '…');
          session.install(event.program);
          break;
        case 'done':
          last = event.revision;
          break;
        case 'error':
          throw Error(event.message);
      }
    },
    signal
  );
  signal.throwIfAborted();
  progress('Waiting for the proposed preview…');
  await session.whenFrame(last);
  signal.throwIfAborted();
  return source;
}
