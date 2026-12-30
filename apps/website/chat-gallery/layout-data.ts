import type { FakeAgentSessionInit } from '@threadplane/core/testing';

export type LayoutMode = 'embedded' | 'popup' | 'sidebar' | 'sidenav';

export const trips = [
  { id: 'portland', title: 'Portland weekend' },
  { id: 'coast', title: 'Oregon coast' },
];

export function mountItinerary(host: HTMLElement, id: string | null) {
  const template = document.querySelector<HTMLTemplateElement>(
    id === 'coast' ? '#coast' : '#portland'
  );
  if (template) host.replaceChildren(template.content.cloneNode(true));
}

export function tripSession(id: string | null): FakeAgentSessionInit {
  const coast = id === 'coast';
  const answer = coast
    ? 'Walk back into Cannon Beach for fish and chips after you visit Haystack Rock.'
    : 'Try the food carts at Midtown Beer Garden. You can walk there from the bookstore.';
  return {
    messages:
      id === 'portland' || coast
        ? [
            {
              role: 'user',
              content: coast
                ? 'Where should we go on Sunday?'
                : 'Where can we get coffee?',
            },
            {
              role: 'assistant',
              content: coast
                ? 'Spend the morning at Cannon Beach. Start at Haystack Rock.'
                : 'Stop at **Case Study Coffee** on your way to Powell’s Books.',
            },
          ]
        : [],
    async onSubmit(_, fake) {
      const stops = fake.stopCount;
      const reply = fake.stream();
      for (const token of answer.match(/\S+\s*/g) ?? []) {
        if (fake.disposed || fake.stopCount !== stops) return 'aborted';
        reply.append(token);
        await new Promise((resolve) => setTimeout(resolve, 140));
      }
      reply.complete();
    },
  };
}
