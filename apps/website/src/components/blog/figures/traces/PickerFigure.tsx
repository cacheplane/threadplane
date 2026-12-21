'use client';
import { useState } from 'react';
import { BeforeAfter } from '../BeforeAfter';
import { ChatReplay, type ReplayTurn } from '../ChatReplay';
import { Figure } from '../Figure';
import { airportName, type Airport } from './labels';
import { tracesScenario as s } from './scenario';

const ASK = 'Which Portland do you mean?';
const CHOICES: Airport[] = ['PWM', 'PDX'];

function FridayChat() {
  return (
    <ChatReplay
      label="Friday’s chat"
      turns={[
        { id: 'm1', role: 'user', text: s.request },
        { id: 'm4', role: 'assistant', text: s.reply },
      ]}
      decision={{
        title: 'Book the 7:10 pm flight?',
        actions: [{ id: 'approve', label: 'Approve', disabled: true }],
        onSelect: () => undefined,
        note: 'The button never says which Portland.',
      }}
    />
  );
}

function PickerChat() {
  const [choice, setChoice] = useState<Airport | null>(null);
  const [approved, setApproved] = useState(false);
  const turns: ReplayTurn[] = [
    { id: 'm1', role: 'user', text: s.request },
    { id: 'ask', role: 'assistant', text: ASK },
  ];
  if (choice) {
    turns.push(
      { id: 'answer', role: 'user', text: `${airportName(choice)}.` },
      { id: 'search', role: 'event', text: `1 search · to=${choice} after=${s.toolCall.args.after}` },
    );
    if (approved) turns.push({ id: 'sent', role: 'event', text: `Approval sent for ${airportName(choice)}` });
  }
  const reset = () => {
    setChoice(null);
    setApproved(false);
  };
  return (
    <ChatReplay
      label="The chat I want"
      turns={turns}
      decision={
        choice === null
          ? {
              title: 'Which Portland?',
              actions: CHOICES.map((code) => ({ id: code, label: airportName(code) })),
              onSelect: (id) => setChoice(id as Airport),
            }
          : {
              title: 'Results are in.',
              actions: [
                { id: 'approve', label: `Approve flight to ${airportName(choice)}`, disabled: approved },
                { id: 'again', label: 'Ask again' },
              ],
              onSelect: (id) => (id === 'again' ? reset() : setApproved(true)),
            }
      }
    />
  );
}

/** Figure 3 of the traces post: Friday's chat beside the one I want. */
export function PickerFigure() {
  return (
    <Figure
      number={3}
      width="wide"
      caption="Friday’s button never said which Portland. Pick one in the second chat and the search waits for your answer."
    >
      <BeforeAfter beforeLabel="Friday" afterLabel="With the picker" before={<FridayChat />} after={<PickerChat />} />
    </Figure>
  );
}
