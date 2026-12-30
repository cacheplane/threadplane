import { lazy, useState } from 'react';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { tokensForReply } from '../src/lib/quickstart-example';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));
const Stream = lazy(() => import('./guide-stream'));

const examples: Record<string, [string, string]> = {
  table: [
    'How should I get downtown from PDX?',
    '**From the airport**\n\n| Ride | Time | Fare |\n| :--- | ---: | ---: |\n| MAX | 40 min | $3 |\n| Cab | 20 min | $45 |\n\nTake **MAX** if you have time.',
  ],
  code: [
    'How do I save that route in TypeScript?',
    "Use the airport code as the key.\n\n```ts title=\"route.ts\"\nexport const PDX = {\n  line: 'Red',\n  stop: 'Pioneer Square',\n};\n```",
  ],
  list: [
    'Where should I go after I drop my bags?',
    '**A morning on foot**\n\n1. Pick up coffee.\n2. Walk to **Powell’s**.\n   - Start in the Rose Room.\n   - Look for local authors.\n3. Head to the food carts.',
  ],
  theme: [
    'Which train goes downtown from PDX?',
    'Take the **MAX Red Line** toward Hillsboro. Get off at Pioneer Courthouse Square.\n\nAllow about 40 minutes.',
  ],
};

function conversation(example: string): FakeAgentSessionInit {
  const [question, answer] = examples[example];
  return {
    messages: [
      { role: 'user', content: question },
      { role: 'assistant', content: answer },
    ],
    async onSubmit(_, fake, options) {
      const stops = fake.stopCount;
      const reply = fake.stream();
      const text =
        example === 'theme'
          ? 'Look for the Red Line signs near baggage claim. The platform is on the lower level.'
          : answer;
      for (const word of tokensForReply(text)) {
        if (
          fake.disposed ||
          fake.stopCount !== stops ||
          options?.signal?.aborted
        ) {
          reply.complete('aborted');
          return 'aborted';
        }
        reply.append(word);
        await new Promise((resolve) => setTimeout(resolve, 140));
      }
      reply.complete();
      return 'success';
    },
  };
}

type Props = { framework: 'angular' | 'react'; guide: string; variant: string };

function Conversation({
  framework,
  example,
}: Pick<Props, 'framework'> & { example: string }) {
  const [config] = useState(() => conversation(example));
  return framework === 'react' ? (
    <ReactChat config={config} />
  ) : (
    <AngularChat config={{ session: config }} />
  );
}

export default function Presentation({ framework, guide, variant }: Props) {
  if (guide === 'streaming')
    return (
      <Stream key={variant} framework={framework} spec={variant === 'spec'} />
    );
  const example = guide === 'theming' ? 'theme' : variant;
  return <Conversation key={example} framework={framework} example={example} />;
}
