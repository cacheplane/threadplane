/// <reference types="vite/client" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { createFakeAgentSession, type FakeAgentSession } from '@threadplane/core/testing';
import { expect, it, vi } from 'vitest';
import { readAnswerUiStream, type AnswerUiBindingOptions } from '../src/index';
import { createRuntime } from '../src/runtime';

const scenario: {
  initial: string;
  block: string;
  acknowledgement: string;
  question: string;
  cases: { name: string; message: string; width: number; sliderFirst: boolean }[];
} = JSON.parse(readFileSync(
  resolve(import.meta.dirname, '../../../fixtures/generative-ui/answer-ui-trajectory.json'), 'utf8'
));

type Loader = NonNullable<AnswerUiBindingOptions['loadRuntime']>;

// jsdom has no workers. Run the compiled answer in the actual QuickJS guest in-process.
async function inProcess(onInstall: () => void): ReturnType<Loader> {
  const runtime = await createRuntime();
  return {
    readAnswerUiStream,
    createAnswerUi({ onFrame }) {
      const guest = runtime.open();
      let revision = 0;
      return {
        install(program) {
          onInstall();
          revision = program.revision;
          onFrame(guest.install(program));
        },
        input(index, value) {
          onFrame(guest.input(revision, index, value));
        },
        whenFrame: async () => undefined,
        dispose: guest.dispose,
      };
    },
  };
}

interface Chat {
  submit(message: string): Promise<void>;
  edit(id: string, message: string): Promise<void>;
}

function panelSession(authorized = true) {
  return createFakeAgentSession({
    commands: ['edit'],
    messages: [
      { id: 'u1', role: 'user', content: scenario.initial },
      {
        id: 'a1', role: 'assistant', content: scenario.block,
        extra: authorized ? { additional_kwargs: { generative_ui_format: 'answer-ui' } } : {},
      },
    ],
    onSubmit(_, fake) {
      if (fake.submits.length === 1) {
        fake.push({ id: 'a2', role: 'assistant', content: scenario.acknowledgement });
      }
    },
  });
}

const sliderName = { name: 'Panel width' };
const shown = (width: number) =>
  expect(document.querySelector('[data-primitive=text]')?.textContent).toBe(`${width * 2} px`);

function expectLocalOnly(command: unknown) {
  expect(JSON.stringify(command)).not.toMatch(/answer_ui_settings|answer_ui_rendered|threadplane_answer_ui/);
}

async function move(slider: HTMLElement, width: number, fake: FakeAgentSession) {
  const sends = fake.submits.length;
  fireEvent.input(slider, { target: { value: String(width) } });
  await waitFor(() => shown(width));
  expect(fake.submits).toHaveLength(sends);
}

/** Run the same conversation in the two stock chat surfaces. Read only the captured sends. */
export function panelTrajectories(
  mount: (session: FakeAgentSession['session'], loadRuntime: Loader) => Promise<Chat>
) {
  async function start(authorized = true) {
    const fake = panelSession(authorized);
    const installed = vi.fn();
    let runtime: ReturnType<Loader>;
    const chat = await mount(fake.session, () => runtime ??= inProcess(installed));
    return { fake, chat, installed };
  }

  it.each(scenario.cases)('$name', async ({ message, width, sliderFirst }) => {
    const { fake, chat, installed } = await start();
    const slider = await screen.findByRole('slider', sliderName, { timeout: 5000 });
    expect(slider).toHaveProperty('value', '240');
    await waitFor(() => shown(240));
    expect(installed).toHaveBeenCalled();

    if (sliderFirst) await move(slider, width, fake);
    await chat.submit(message);
    expect(fake.submits[0].input).toMatchObject({
      message,
      state: { gen_ui_mode: 'answer-ui' },
    });
    expectLocalOnly(fake.submits[0]);
    await screen.findByText(scenario.acknowledgement);
    if (!sliderFirst) await move(slider, width, fake);
    expect(screen.getByRole('slider', sliderName)).toBe(slider);
    expect(slider).toHaveProperty('value', String(width));
    shown(width);

    await chat.submit(scenario.question);
    expect(fake.submits).toHaveLength(2);
    expect(fake.submits[1].input).toMatchObject({
      message: scenario.question,
      state: { gen_ui_mode: 'answer-ui' },
    });
    expectLocalOnly(fake.submits[1]);
  }, 10000);

  it('keeps changed controls local on edits before and after the original reply', async () => {
    const { fake, chat } = await start();
    const slider = await screen.findByRole('slider', sliderName, { timeout: 5000 });
    const { width, message } = scenario.cases[0];
    await move(slider, width, fake);
    await chat.submit(message);
    const second = fake.session.getSnapshot().messages[2];
    await chat.edit(second.id, 'Keep the current width');
    expect(fake.edits[0].options).toEqual({ metadata: { gen_ui_mode: 'answer-ui' } });
    await chat.edit('u1', 'Start over');
    expect(fake.submits).toHaveLength(1);
    expect(fake.edits).toHaveLength(2);
    expect(fake.edits[1].options).toEqual({ metadata: { gen_ui_mode: 'answer-ui' } });
    expectLocalOnly(fake.edits);
  }, 10000);

  it('never runs or reports the same restored block without authorization', async () => {
    const { fake, chat, installed } = await start(false);
    await screen.findByText(/function Answer/, { selector: 'code' });
    expect(screen.queryByRole('slider', sliderName)).toBeNull();
    await chat.submit(scenario.question);
    expect(installed).not.toHaveBeenCalled();
    expectLocalOnly(fake.submits[0]);
  });
}
