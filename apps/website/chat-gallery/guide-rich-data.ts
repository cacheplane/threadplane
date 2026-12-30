import { basicCatalogId } from '@threadplane/a2ui';
import type {
  FakeAgentSession,
  FakeAgentSessionInit,
} from '@threadplane/core/testing';

const surfaceId = 'trip';
const components = [
  { id: 'root', component: 'Column', children: ['size', 'seats'] },
  {
    id: 'size',
    component: 'Text',
    text: { '@call': 'formatString', args: { value: 'Party of ${/seats}' } },
  },
  {
    id: 'seats',
    component: 'Slider',
    label: 'Seats',
    min: 2,
    max: 8,
    steps: 6,
    value: { '@path': '/seats' },
  },
];

const surface = [
  '---a2ui_JSON---',
  ...[
    { createSurface: { surfaceId, catalogId: basicCatalogId } },
    { updateDataModel: { surfaceId, path: '/seats', value: 3 } },
    { updateComponents: { surfaceId, components } },
  ].map((frame) => JSON.stringify({ version: '1.0', ...frame })),
].join('\n');

const spec = JSON.stringify({
  root: 'fare',
  elements: { fare: { type: 'Fare', props: { price: 25 } } },
});

const answer = `The shuttle costs **$25 per seat**.

\`\`\`answer-ui-v1
function Answer() {
  const [n, setN] = useState(3)
  return (
    <stack>
      <input type="range" label="Seats"
        min={2} max={8} value={n}
        onChange={setN} />
      <metric label="Total"
        value={"$" + n * 25} />
    </stack>
  )
}
\`\`\`

Children under five ride free.`;

export function question(variant: string) {
  switch (variant) {
    case 'render':
    case 'answer':
      return 'How much is the airport shuttle for our group?';
    case 'ask':
    case 'function':
      return 'Which time zone should the itinerary use?';
    default:
      return 'Let me choose how many seats we need.';
  }
}

export function messageConfig(variant: string): FakeAgentSessionInit {
  const content =
    variant === 'render' ? spec : variant === 'answer' ? answer : surface;
  return {
    async onSubmit(_, fake) {
      // Let Chat see the new turn before the Answer UI fence closes.
      const block = content.indexOf('```');
      const split = block > 0 ? block : 0;
      const stops = fake.stopCount;
      const reply = fake.stream({ text: content.slice(0, split) });
      if (split) await new Promise((done) => window.setTimeout(done, 100));
      if (fake.disposed || fake.stopCount !== stops) return;
      reply.append(content.slice(split));
      reply.complete();
    },
  };
}

export function toolConfig(
  variant: string,
  execute?: (fake: FakeAgentSession, id: string) => Promise<void>
): FakeAgentSessionInit {
  const name = variant === 'ask' ? 'pick_zone' : 'browser_zone';
  return {
    commands: ['clientTools'],
    onSubmit(_, fake) {
      const { messages, toolCalls } = fake.session.getSnapshot();
      const id = name + '-' + messages.length;
      const call = { id, name, args: {}, status: 'pending' } as const;
      fake.set({
        messages: [
          ...messages,
          { role: 'assistant', content: '', toolCallIds: [id] },
        ],
        toolCalls: [...toolCalls, call],
        pendingClientTools: [call],
      });
      return execute?.(fake, id);
    },
  };
}

// Repeat the local handler's actual result in the next scripted reply.
export function showResults(fake: FakeAgentSession) {
  const seen = new Set<string>();
  return fake.session.subscribe(() => {
    const { messages, toolCalls } = fake.session.getSnapshot();
    for (const call of toolCalls) {
      if (call.status !== 'complete' || seen.has(call.id)) continue;
      seen.add(call.id);
      const content = `Use **${call.result}** for this trip.`;
      fake.set({ messages: [...messages, { role: 'assistant', content }] });
    }
  });
}
