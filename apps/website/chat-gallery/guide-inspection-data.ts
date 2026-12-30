import type { FakeAgentSessionInit } from '@threadplane/core/testing';

export const question = 'How do I get from PDX to downtown Portland?';
export const route = {
  done: {
    state: 'done',
    label: 'Checked the Red Line',
    meta: '320 ms',
    detail: 'PDX → Pioneer Square North · 38 min',
    reply:
      'Take the MAX Red Line toward Hillsboro. Get off at Pioneer Square North.',
  },
  running: {
    state: 'running',
    label: 'Checking the Red Line',
    meta: 'Live',
    detail: 'Looking up departures from PDX.',
    reply: '',
  },
  error: {
    state: 'error',
    label: 'Schedule unavailable',
    meta: 'Timeout',
    detail: 'No response from the transit feed after 5 seconds.',
    reply:
      'The Red Line serves downtown, but I couldn’t verify the next departure.',
  },
} as const;

export const trip = { city: 'Portland', seats: 2 };
export const checkpoints = [
  { id: 'first', label: 'One traveler', values: { ...trip, seats: 1 } },
  { id: 'second', label: 'Added a traveler', values: trip },
];

export function booking(variant: string): FakeAgentSessionInit {
  const flight = { flight: 'AS 204', to: 'PDX', day: 'Saturday', fare: '$189' };
  const message = 'AS 204 to Portland on Saturday · $189';
  const requests = [
    {
      id: 'flight',
      message,
      value: variant === 'details' ? flight : { ...flight, reason: message },
    },
  ];
  const interrupts =
    variant === 'two'
      ? [
          ...requests,
          { id: 'bag', message: 'Add a checked bag · $35', value: 'bag' },
        ]
      : requests;

  return {
    messages: [
      { role: 'user', content: 'Find a Saturday flight to Portland.' },
    ],
    interrupts,
    onResume(answers, fake) {
      const summary = answers.map((answer) => {
        if (answer.status !== 'resolved') return 'Cancelled.';
        const value = answer.value;
        if (typeof value === 'string') return 'Requested change: ' + value;
        const label =
          answer.interruptId === 'flight' ? 'Flight' : 'Checked bag';
        return (
          label +
          (typeof value === 'object' &&
          value !== null &&
          'approved' in value &&
          value.approved
            ? ' approved.'
            : ' declined.')
        );
      });
      fake.push({ role: 'assistant', content: summary.join(' ') });
    },
    onSubmit(_, fake) {
      fake.setInterrupts(interrupts);
      return 'paused';
    },
  };
}
