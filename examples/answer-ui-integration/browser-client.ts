import { createSession as agui } from '@threadplane/ag-ui';
import { createSession as langgraph } from '@threadplane/langgraph';
import type { AgentSession } from '@threadplane/core';

type Options = {
  framework: 'angular' | 'react';
  native: boolean;
  threadId: string;
  authorization: string;
  slider: string;
};

declare global {
  interface Window {
    runProbe: (options: Options) => Promise<string[]>;
    editSlider: (id: string) => Promise<void>;
    clearTurn: () => Promise<void>;
  }
}

window.runProbe = async ({
  framework,
  native,
  threadId,
  authorization,
  slider,
}) => {
  const send = window.fetch.bind(window);
  const stream = native ? '/threads/' + threadId + '/runs/stream' : '/agent';
  // The SDK owns the request. Add only the test application's session credential.
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (
      native &&
      request.method === 'GET' &&
      request.url.startsWith(
        location.origin + '/threads/' + threadId + '/runs/'
      )
    ) {
      return send(request.url, {
        headers: { authorization },
        redirect: 'error',
        signal: request.signal,
      });
    }
    if (request.url !== location.origin + stream || request.method !== 'POST') {
      throw new Error('Unexpected request from browser session.');
    }
    request.headers.set('authorization', authorization);
    return send(request.url, {
      method: 'POST',
      headers: request.headers,
      body: await request.text(),
      signal: request.signal,
      redirect: 'error',
    });
  };
  let enabled = true;
  const common = {
    threadId,
    telemetry: false as const,
    answerUiControls: {
      version: 1,
      verified: true,
      enabled: () => enabled,
    } as const,
  };
  const session: AgentSession = native
    ? langgraph({
        ...common,
        apiUrl: location.origin,
        assistantId: 'chat',
        autoLoad: false,
        clientOptions: { maxRetries: 0 },
      })
    : agui({ ...common, url: location.origin + stream, fetch: window.fetch });
  const { mount } =
    framework === 'angular'
      ? await import('./angular-client')
      : await import('./react-client');
  const destroy = await mount(session, slider);
  const snapshots: string[] = [];
  const off = session.subscribe(() =>
    snapshots.push(JSON.stringify(session.getSnapshot()))
  );
  async function submit(prompt: string, expected: string) {
    if ((await session.submit(prompt)) !== 'success')
      throw new Error('Browser submit failed.');
    const reply = session.getSnapshot().messages.at(-1);
    if (
      !reply?.id ||
      reply.role !== 'assistant' ||
      reply.content !== expected
    ) {
      throw new Error('Unexpected browser reply.');
    }
    return reply.id;
  }
  try {
    const id = await submit('Show slider', slider);
    await window.editSlider(id);
    await submit('Use my setting', 'Applied.');
    enabled = false;
    await window.clearTurn();
    await submit('Next turn', 'Plain.');
    return snapshots;
  } finally {
    off();
    destroy();
    await session.dispose();
    window.fetch = send;
  }
};
