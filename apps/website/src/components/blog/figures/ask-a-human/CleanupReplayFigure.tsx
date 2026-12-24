'use client';
import { useState } from 'react';
import { ChatReplay, type ReplayTurn } from '../ChatReplay';
import { Figure } from '../Figure';
import { askScenario as s } from './scenario';

type Answer = keyof typeof s.answers;

const OPENING: ReplayTurn[] = [
  { id: 'ask', role: 'user', text: s.prompt },
  { id: 'list', role: 'event', text: s.listed },
  { id: 'pause', role: 'event', text: s.paused },
];

function resultTurns(answer: Answer): ReplayTurn[] {
  const chosen = s.answers[answer];
  const turns: ReplayTurn[] = [
    { id: 'sent', role: 'event', text: chosen.sent },
    { id: 'result', role: 'event', text: <code>{chosen.result}</code> },
  ];
  if (answer === 'accept') turns.push({ id: 'reply', role: 'assistant', text: s.answers.accept.reply });
  else turns.push({ id: 'next', role: 'event', text: s.answers.ignore.next });
  return turns;
}

/**
 * Figure 2 of the ask-a-human post: the demo's recorded cleanup. It lists
 * freely, pauses once with the real reason, and Accept or Ignore resumes the
 * same tool call with the value the demo sends.
 */
export function CleanupReplayFigure() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const turns = answer ? [...OPENING, ...resultTurns(answer)] : OPENING;

  return (
    <Figure
      number={2}
      width="text"
      caption="The cleanup lists freely and pauses once, with the exact backups and the space they free. Accept and Ignore answer that one pause."
    >
      <ChatReplay
        label="The backup cleanup"
        turns={turns}
        decision={
          answer === null
            ? {
                title: s.panelTitle,
                note: s.reason,
                actions: [
                  { id: 'accept', label: s.answers.accept.label },
                  { id: 'ignore', label: s.answers.ignore.label },
                ],
                onSelect: (id) => setAnswer(id as Answer),
              }
            : {
                title: 'Try the other answer.',
                actions: [{ id: 'reset', label: 'Start over' }],
                onSelect: () => setAnswer(null),
              }
        }
      />
    </Figure>
  );
}
