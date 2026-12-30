import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { tokensForReply } from '../src/lib/quickstart-example';

export const prompts: Record<string, string> = {
  Directions: 'How do I get there?',
  Hours: 'When do the carts open?',
};

function answer(question: string) {
  if (/\b(when|hours?|open|close|time)\b/i.test(question)) {
    return 'Hours vary by cart. For lunch, I’d aim for **noon**.';
  }
  if (/\b(how|directions?|walk|route)\b/i.test(question)) {
    return 'From **Powell’s Books**, head east on Burnside and turn right on SW 5th Avenue.';
  }
  return 'I’d pair lunch at the carts with an afternoon at **Powell’s Books**.';
}

export const trip: FakeAgentSessionInit = {
  messages: [
    { role: 'user', content: 'Where should we eat in Portland?' },
    {
      role: 'assistant',
      content: 'Try the **Midtown Beer Garden** food carts.',
    },
  ],
  async onSubmit(input, fake, options) {
    const question = typeof input === 'string' ? input : input.message;
    const stops = fake.stopCount;
    const reply = fake.stream();
    for (const word of tokensForReply(answer(question))) {
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (fake.disposed) return 'aborted';
      if (fake.stopCount !== stops || options?.signal?.aborted) {
        reply.complete('aborted');
        return 'aborted';
      }
      reply.append(word);
    }
    reply.complete();
    return 'success';
  },
};
