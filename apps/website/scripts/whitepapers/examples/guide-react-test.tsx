import { createFakeAgentSession } from '@threadplane/core/testing';
import { Chat } from '@threadplane/react/chat';

// No server and no model: a scripted session behind the real component.
export function buildScriptedChat() {
  const fake = createFakeAgentSession({
    onSubmit: (input, session) => {
      const reply = session.stream();
      reply.append(`Planning: ${input}`);
      reply.complete();
    },
  });
  // Render this with your test library, then assert on fake.submits.
  return { fake, element: <Chat session={fake.session} /> };
}
