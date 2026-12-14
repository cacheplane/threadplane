import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, expect, it } from 'vitest';
import {
  createSession as createAgUiSession,
  FakeAgent,
} from '@threadplane/ag-ui';
import type { AgentSession } from '@threadplane/core';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  createSession as createLangGraphSession,
  FakeStreamTransport,
} from '@threadplane/langgraph';
import {
  AgentProvider,
  type AgentSessionFactoryContext,
} from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';

afterEach(cleanup);

const reply = 'Let’s start at Powell’s Books.';
const stream = { tokens: ['Port', 'land'], delayMs: 5 };

const factories = {
  async fake() {
    return createFakeAgentSession({
      onSubmit(_, fake) {
        const response = fake.stream();
        response.append(reply);
        response.complete();
      },
    }).session;
  },
  async langgraph(context: AgentSessionFactoryContext) {
    return createLangGraphSession({
      ...context,
      assistantId: 'chat',
      transport: new FakeStreamTransport(stream),
    });
  },
  async agUi(context: AgentSessionFactoryContext) {
    return createAgUiSession({ ...context, agent: new FakeAgent(stream) });
  },
};

it.each(Object.entries(factories))(
  'keeps two quickstart turns in Chat with the %s factory',
  async (kind, factory) => {
    const observed = new Set<unknown>();
    let unsubscribe: (() => void) | undefined;
    let session: AgentSession | undefined;
    const view = render(
      <StrictMode>
        <AgentProvider
          createSession={async (context) => {
            const current: AgentSession = await factory(context);
            session = current;
            unsubscribe?.();
            unsubscribe = current.subscribe(() =>
              observed.add(current.getSnapshot().messages.at(-1)?.content)
            );
            return current;
          }}
        >
          <Chat placeholder="Where would you like to go?" />
        </AgentProvider>
      </StrictMode>
    );

    const answer = kind === 'fake' ? reply : 'Portland';
    const questions = [
      'Where should I start a day in Portland?',
      'Where can I get coffee nearby?',
    ];
    for (const [index, question] of questions.entries()) {
      const input = await view.findByRole('textbox', { name: 'Message' });
      await waitFor(() => expect(input).toHaveProperty('disabled', false));
      fireEvent.change(input, { target: { value: question } });
      fireEvent.click(view.getByRole('button', { name: 'Send' }));
      await waitFor(
        () => {
          expect(view.getAllByText(answer)).toHaveLength(index + 1);
          expect(session?.getSnapshot().status).toBe('idle');
        },
        { timeout: 10000 }
      );
    }

    unsubscribe?.();
    expect(
      session?.getSnapshot().messages.map((message) => message.content)
    ).toEqual([questions[0], answer, questions[1], answer]);
    if (kind !== 'fake') expect(observed.has('Port')).toBe(true);
  }
);
