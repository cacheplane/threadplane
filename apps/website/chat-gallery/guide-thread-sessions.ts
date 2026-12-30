import type { AgentMessageVersions } from '@threadplane/core';
import type {
  FakeAgentSession,
  FakeAgentSessionInit,
  FakeMessageInput,
} from '@threadplane/core/testing';

const sunny = 'Plan a sunny day in Portland.';
const rainy = 'Plan a rainy day in Portland.';

function reply(question: string): string {
  if (/rain|indoor|wet/i.test(question)) {
    return 'Start at **Powell’s Books**. Spend the afternoon inside the Portland Art Museum.';
  }
  if (/lunch|food|eat/i.test(question)) {
    return 'Stop for lunch at the food carts at **Midtown Beer Garden**.';
  }
  return 'Walk the **Eastbank Esplanade** in the morning. Take a picnic to Washington Park.';
}

// Every version owns its follow-ups. Switching the first question restores
// even the edits made to a later question on that path.
type Turn = { id: string; question: string; next: Fork };
type Fork = { index: number; turns: Turn[] };

export function editSession(versions: boolean): FakeAgentSessionInit {
  let sequence = 0;
  const turn = (question: string): Turn => ({
    id: 'trip-' + ++sequence,
    question,
    next: { index: 0, turns: [] },
  });
  const first = {
    index: versions ? 1 : 0,
    turns: versions ? [turn(sunny), turn(rainy)] : [turn(sunny)],
  };
  const forks = new Map<string, Fork>();
  let tail = first;
  function snapshot() {
    const messages: FakeMessageInput[] = [];
    const choices: Record<string, AgentMessageVersions> = {};
    forks.clear();
    tail = first;
    while (tail.turns.length) {
      const { index, turns } = tail;
      const { id, question, next } = turns[index];
      forks.set(id, tail);
      if (turns.length > 1) choices[id] = { index, count: turns.length };
      messages.push(
        { id, role: 'user', content: question },
        { id: id + '-reply', role: 'assistant', content: reply(question) }
      );
      tail = next;
    }
    return { messages, ...(versions && { versions: choices }) };
  }
  function append(fake: FakeAgentSession, fork: Fork, text: string) {
    if (!versions) fork.turns.length = 0;
    fork.index = fork.turns.push(turn(text)) - 1;
    fake.set(snapshot());
  }
  return {
    ...snapshot(),
    onSubmit(input, fake) {
      append(fake, tail, typeof input === 'string' ? input : input.message);
    },
    onEdit(fake) {
      const edit = fake.edits.at(-1);
      const fork = edit && forks.get(edit.messageId);
      if (!edit || !fork) throw new Error('Choose a visible question to edit.');
      append(fake, fork, edit.content);
    },
    ...(versions && {
      onSelectVersion(fake: FakeAgentSession) {
        const choice = fake.versionSelections.at(-1);
        const fork = choice && forks.get(choice.messageId);
        if (!choice || !fork?.turns[choice.index]) {
          throw new Error('Choose a saved version of this question.');
        }
        fork.index = choice.index;
        fake.set(snapshot());
      },
    }),
  };
}
