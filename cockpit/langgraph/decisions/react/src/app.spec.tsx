import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDecisionsApplication, type DecisionsSession, type DecisionsToolCatalog } from './application';
import { DecisionsDemo } from './app';

const factory = vi.hoisted(() => vi.fn());
vi.mock('./connection', () => ({ createConnectedApplication: factory }));
afterEach(cleanup);
beforeEach(() => factory.mockReset());
function setup() {
  let tools!: DecisionsToolCatalog;
  const observers = new Set<() => void>();
  type State = ReturnType<DecisionsSession['getSnapshot']>;
  let state: State = { status: 'idle', messages: [], toolCalls: [], interrupts: [] };
  const session: DecisionsSession = {
    getSnapshot: () => state,
    subscribe: (notify) => { observers.add(notify); return () => observers.delete(notify); },
    submit: vi.fn(async (_text, options) => {
      state = {
        ...state,
        decisions: [{
          id: 'd1', name: 'choose-components', site: 'run', at: '2026-12-20T00:00:00Z',
          answers: { weather_card: { type: 'yesNo', probability: 0.9 }, flight_status: { type: 'yesNo', probability: 0.2 } },
          outcome: { status: 'acted', selected: ['weather_card'] },
        }],
      };
      for (const notify of observers) notify();
      await tools.weather_card.handler(
        { airport: '<script>SFO</script>', temperatureC: 18, conditions: 'Fog', windKts: 12 },
        { signal: options!.signal! },
      );
      return 'success';
    }),
    stop: vi.fn(async () => undefined), dispose: vi.fn(async () => undefined),
  };
  factory.mockImplementation(() => createDecisionsApplication({
    createThread: async () => 'confirmed',
    sessionFactory: (_id, catalog) => { tools = catalog; return session; },
  }));
  const ready = vi.fn();
  const view = render(<DecisionsDemo connection={{ apiUrl: 'https://example.test', headers: {} }} onReady={ready} />);
  return { view, ready };
}

it('presents the chat, an empty components section and the offered panel', () => {
  const h = setup();
  expect(h.view.getByRole('heading', { name: 'Model decisions' })).toBeTruthy();
  expect(h.view.getByRole('region', { name: 'Components' }).textContent).toContain('No components yet.');
  expect(h.view.getByText('Send a message to see which components the decision model offers.')).toBeTruthy();
  expect((h.view.getByRole('textbox', { name: 'Message', exact: true }) as HTMLTextAreaElement).placeholder)
    .toBe('Ask about weather, a flight or an airport…');
  expect(h.ready).toHaveBeenCalledTimes(1);
});

it('shows the components a run displays and the decision that offered them, then clears on a new conversation', async () => {
  const h = setup();
  fireEvent.change(h.view.getByRole('textbox', { name: 'Message', exact: true }), { target: { value: 'Weather at SFO?' } });
  fireEvent.click(h.view.getByRole('button', { name: 'Send', exact: true }));
  const section = h.view.getByRole('region', { name: 'Components' });
  await waitFor(() => expect(section.querySelector('[data-component="weather_card"]')).toBeTruthy());
  expect(section.textContent).toContain('<script>SFO</script>');
  expect(section.querySelector('script')).toBeNull();
  expect(h.view.getByText('90%')).toBeTruthy();
  expect(h.view.getByText('Held back')).toBeTruthy();
  await waitFor(() => expect((h.view.getByRole('button', { name: 'New conversation' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(h.view.getByRole('button', { name: 'New conversation' }));
  await waitFor(() => expect(factory).toHaveBeenCalledTimes(2));
  expect(h.view.getByRole('region', { name: 'Components' }).textContent).toContain('No components yet.');
});
