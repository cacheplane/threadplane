import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ToolViewsDemo } from './app';
import type { WeatherReading } from './tool-view-policy';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  snapshot: undefined as unknown,
}));
vi.mock('./connection', () => ({ createConnectedApplication: mocks.create }));
vi.mock('@threadplane/react', () => ({ useAgent: () => mocks.snapshot }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const reading: WeatherReading = {
  location: 'San Francisco',
  temperatureF: 68,
  conditions: 'Sunny',
  humidity: 55,
  windMph: 8,
};
function fixture(views: unknown[] = [], update = {}) {
  mocks.snapshot = {
    views,
    busy: false,
    canSubmit: true,
    outcome: null,
    error: null,
    viewGeneration: 0,
    ...update,
  };
  const application = {
    getSnapshot: () => mocks.snapshot,
    submit: vi.fn(),
    edit: vi.fn(async () => true),
    newConversation: vi.fn(),
    stop: vi.fn(),
    dispose: vi.fn(),
  };
  mocks.create.mockReturnValue(application);
  const ready = vi.fn();
  const rendered = render(
    <ToolViewsDemo
      connection={{ url: 'PRIVATE_ENDPOINT', label: 'Shared runtime' }}
      onReady={ready}
    />
  );
  return { application, ready, rendered };
}
it('shows lazy ready native input and keeps the endpoint out of the visible UI', () => {
  const { application, ready } = fixture();
  expect(ready).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe('Ready.');
  expect(
    screen.getByRole('region', { name: 'Runtime connection', hidden: true }).textContent
  ).toContain('Shared runtime');
  expect(screen.queryByText('PRIVATE_ENDPOINT')).toBeNull();
  expect(application.submit).not.toHaveBeenCalled();
});
it('keeps native literal text, tool observation and weather data with their assistant owner', () => {
  const text = '<img src=x onerror=alert(1)> **literal**';
  fixture([
    {
      id: 'human',
      text: { id: 'human', role: 'user', content: text },
      tools: [],
    },
    {
      id: 'owner',
      tools: [
        {
          id: 'call',
          name: 'weather_card',
          argumentsText: '{"location":"San Francisco"}',
          resultText: JSON.stringify(reading),
          weather: reading,
        },
      ],
    },
    {
      id: 'answer',
      text: { id: 'answer', role: 'assistant', content: 'Ready.' },
      tools: [],
    },
  ]);
  const conversation = screen.getByRole('region', { name: 'Conversation' });
  expect(within(conversation).getByText(text)).toBeTruthy();
  expect(conversation.querySelectorAll('img')).toHaveLength(0);
  const owner = conversation.querySelector('[data-weather-message="owner"]')!;
  expect(
    within(owner as HTMLElement).getByRole('heading', {
      name: 'Weather for San Francisco',
    })
  ).toBeTruthy();
  expect(owner.textContent).toContain('68');
  expect(owner.textContent).toContain('Sunny');
  expect(owner.querySelector('.tp-tool-activity')).toBeTruthy();
  expect(
    owner.querySelector('.tp-tool-activity details')?.hasAttribute('open')
  ).toBe(false);
  expect(
    within(owner)
      .getByRole('heading', { name: 'Weather for San Francisco' })
      .closest('details')
  ).toBeNull();
  expect(conversation.querySelectorAll('[data-weather-message]')).toHaveLength(
    3
  );
});
it('partial arguments stay pending and do not display an invented reading', () => {
  fixture(
    [
      {
        id: 'owner',
        tools: [
          { id: 'call', name: 'weather_card', argumentsText: '{"location":' },
        ],
      },
    ],
    { busy: true, canSubmit: false }
  );
  expect(screen.getByText('Waiting for weather data…')).toBeTruthy();
  expect(screen.queryByText('Sunny')).toBeNull();
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe(
    'Getting a weather reading…'
  );
});
it('New and unmount delegate lifetime to the application', () => {
  const { application, rendered } = fixture();
  fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
  expect(application.newConversation).toHaveBeenCalledTimes(1);
  rendered.unmount();
  expect(application.dispose).toHaveBeenCalledTimes(1);
});
it('uncertain results require New and disable another Send', () => {
  fixture([], {
    canSubmit: false,
    error: 'The reading could not be confirmed.',
  });
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe(
    'Start a new conversation to continue.'
  );
  expect(
    screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled')
  ).toBe(true);
  expect(screen.getByRole('alert').textContent).toBe(
    'The reading could not be confirmed.'
  );
});
const turns = [
  { id: 'u1', text: { id: 'u1', role: 'user', content: 'Alpha' }, tools: [] },
  {
    id: 'owner',
    tools: [
      {
        id: 'call',
        name: 'weather_card',
        argumentsText: '{"location":"San Francisco"}',
        resultText: JSON.stringify(reading),
        phase: 'complete',
        weather: reading,
      },
    ],
  },
  {
    id: 'a1',
    text: { id: 'a1', role: 'assistant', content: 'Reply to Alpha' },
    tools: [],
  },
  { id: 'u2', text: { id: 'u2', role: 'user', content: 'Beta' }, tools: [] },
  {
    id: 'a2',
    text: { id: 'a2', role: 'assistant', content: 'Reply to Beta' },
    tools: [],
  },
];
const edits = () =>
  screen.getAllByRole('button', { name: 'Edit message' }) as HTMLButtonElement[];
it('Edit shows on sent messages only, opens the editor with the text, and Cancel sends nothing', () => {
  const { application } = fixture(turns);
  const conversation = screen.getByRole('region', { name: 'Conversation' });
  expect(edits()).toHaveLength(2);
  expect(
    [...conversation.querySelectorAll('[data-weather-message]')].map(
      (row) => within(row as HTMLElement).queryAllByRole('button', { name: 'Edit message' }).length
    )
  ).toEqual([1, 0, 0, 1, 0]);
  fireEvent.click(edits()[0]);
  const field = screen.getByRole('textbox', {
    name: 'Message text',
  }) as HTMLTextAreaElement;
  expect(field.value).toBe('Alpha');
  expect(field.closest('[data-weather-message]')?.getAttribute('data-weather-message')).toBe('u1');
  expect(screen.getByText('Later messages will be removed.')).toBeTruthy();
  // The message being edited offers no second Edit; the weather card stays.
  expect(edits()).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Weather for San Francisco' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(within(conversation).getByText('Alpha')).toBeTruthy();
  expect(application.edit).not.toHaveBeenCalled();
});
it('Send in the editor calls edit for that message and does not submit', () => {
  const { application } = fixture(turns);
  fireEvent.click(edits()[1]);
  // The latest message has nothing after it to remove.
  expect(screen.queryByText('Later messages will be removed.')).toBeNull();
  const field = screen.getByRole('textbox', { name: 'Message text' });
  fireEvent.change(field, { target: { value: 'Gamma' } });
  fireEvent.click(
    within(field.closest('.tp-message-editor') as HTMLElement).getByRole(
      'button',
      { name: 'Send' }
    )
  );
  expect(application.edit).toHaveBeenCalledExactlyOnceWith('u2', 'Gamma');
  expect(application.submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
it.each([
  ['while a response arrives', { busy: true, canSubmit: false, activity: 'running' }],
  ['when a new conversation is required', { busy: false, canSubmit: false }],
] as const)('Edit is disabled %s', (_name, update) => {
  const { application } = fixture(turns, update);
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  fireEvent.click(edits()[0]);
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(application.edit).not.toHaveBeenCalled();
});
