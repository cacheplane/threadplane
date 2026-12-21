// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { StrandsStreamFigure } from './StrandsStreamFigure';

const events = () =>
  within(screen.getByRole('region', { name: 'Events from the server' }));
const agent = () =>
  within(screen.getByRole('region', { name: 'What Angular sees' }));
const current = () =>
  events()
    .getAllByRole('listitem')
    .find((li) => li.getAttribute('aria-current') === 'step');
const status = () => agent().getByText(/^(running|idle)$/).textContent;
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const recorded = () =>
  fireEvent.click(screen.getByRole('radio', { name: 'Recorded reply' }));

describe('StrandsStreamFigure', () => {
  it('opens on the last event of this tutorial’s word_count stream, also without JavaScript', () => {
    const html = renderToString(<StrandsStreamFigure />);
    expect(html).toContain('That sentence has 7 words.');
    expect(html).not.toContain('2+2 equals 4.');
    render(<StrandsStreamFigure />);
    expect(
      screen
        .getByRole('radio', { name: 'word_count tool' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(current()?.textContent).toMatch(/^RUN_FINISHED/);
    expect(status()).toBe('idle');
    expect(agent().getByText('That sentence has 7 words.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next event' })).toHaveProperty(
      'disabled',
      true
    );
  });

  it('switches to the recorded reply on its last event, with the whole answer', () => {
    render(<StrandsStreamFigure />);
    recorded();
    expect(current()?.textContent).toBe('RUN_FINISHEDsuccess');
    expect(agent().getByText('2+2 equals 4.')).toBeTruthy();
  });

  it('starts over with only your message and a running agent', () => {
    render(<StrandsStreamFigure />);
    recorded();
    press('Start over');
    expect(current()?.textContent).toBe('submit()');
    expect(status()).toBe('running');
    expect(agent().getByText('Hello! What is 2+2?')).toBeTruthy();
    expect(agent().queryByText(/equals/)).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Next event' })
    );
  });

  it('grows the same assistant message one piece at a time', () => {
    render(<StrandsStreamFigure />);
    recorded();
    press('Start over');
    for (let i = 0; i < 5; i += 1) press('Next event');
    expect(agent().getByText('2')).toBeTruthy();
    press('Next event');
    expect(agent().getByText('2+')).toBeTruthy();
    expect(agent().queryByText('2')).toBeNull();
    press('Back');
    expect(agent().getByText('2')).toBeTruthy();
  });

  it('moves focus to Start over when Next reaches the last event', () => {
    render(<StrandsStreamFigure />);
    press('Back');
    press('Next event');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Start over' })
    );
  });

  it('switches to the word_count stream and shows the tool call and its result', () => {
    render(<StrandsStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'word_count tool' }));
    expect(
      screen
        .getByRole('radio', { name: 'word_count tool' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(agent().getByText('word_count')).toBeTruthy();
    expect(agent().getByText('7')).toBeTruthy();
    expect(agent().getByText('That sentence has 7 words.')).toBeTruthy();
  });

  it('shows the tool call running before its result arrives', () => {
    render(<StrandsStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'word_count tool' }));
    press('Start over');
    for (let i = 0; i < 5; i += 1) press('Next event');
    expect(current()?.textContent).toMatch(/^TOOL_CALL_ARGS/);
    const tool = agent().getByText('word_count').closest('li');
    expect(tool?.hasAttribute('data-busy')).toBe(true);
    expect(agent().queryByText('7')).toBeNull();
  });

  it('announces each step once, in one status element', () => {
    render(<StrandsStreamFigure />);
    press('Start over');
    press('Next event');
    const live = screen.getAllByRole('status');
    expect(live).toHaveLength(1);
    expect(live[0].textContent).toBe('RUN_STARTED');
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(0);
  });

  it('states its point in the caption', () => {
    render(<StrandsStreamFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Each event the bridge sends is one small change to the Angular agent. Step through the word_count call from this tutorial’s server, or a recorded Strands reply.'
    );
  });
});
