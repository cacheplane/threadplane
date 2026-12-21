// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';
import { ObserverFigure } from './ObserverFigure';

const fact = (term: string) =>
  [...document.querySelectorAll('.blog-observe-facts > div')]
    .find((row) => row.querySelector('dt')?.textContent === term)
    ?.querySelector('dd')?.textContent;
const headers = () => [...document.querySelectorAll('.blog-observe-header')].map((el) => el.textContent);
const events = () => [...document.querySelectorAll('.blog-observe-log li code')].map((el) => el.textContent);

describe('ObserverFigure', () => {
  it('starts idle with one header and two subscriptions, in the server render', () => {
    const html = renderToString(<ObserverFigure />);
    expect(html).toContain('Idle');
    expect(html).toContain('Suggestion 1: Powell&#x27;s Books.');
    render(<ObserverFigure />);
    expect(fact('Subscriptions')).toBe('2');
    expect(fact('Runs started')).toBe('0');
  });

  it('hiding and showing the header mid-run only releases and resubscribes', () => {
    render(<ObserverFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(headers()).toEqual(['Receiving a response']);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the header' }));
    expect(headers()).toEqual([]);
    expect(fact('Subscriptions')).toBe('1');
    expect(fact('Session status')).toBe('running');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the header' }));
    expect(headers()).toEqual(['Receiving a response']);
    expect(fact('Runs started')).toBe('1');
    expect(events()).toEqual(['Run started', 'Header released its subscription', 'Header subscribed']);
  });

  it('a second header reads the same snapshot', () => {
    render(<ObserverFigure />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show a second header' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(headers()).toEqual(['Receiving a response', 'Receiving a response']);
    expect(fact('Subscriptions')).toBe('3');
  });

  it('only Finish ends the run, with the trip planner’s answer', () => {
    render(<ObserverFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Finish the run' }));
    expect(fact('Runs started')).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(fact('Runs started')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Finish the run' }));
    expect(screen.getByText('Suggestion 2: Cannon Beach.')).toBeTruthy();
    expect(headers()).toEqual(['Idle']);
    expect(events().at(-1)).toBe('Answer saved → Suggestion 2: Cannon Beach.');
  });

  it('keeps focus on a button that has nothing to do, and announces through one live region', () => {
    render(<ObserverFigure />);
    const send = screen.getByRole('button', { name: 'Send' });
    send.focus();
    fireEvent.click(send);
    expect(send.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(send);
    expect([...document.querySelectorAll('[aria-live], [role="status"]')].map((el) => el.className)).toEqual([
      'blog-observe-status',
    ]);
    expect(screen.getByRole('status').textContent).toBe('Run started. The headers say Receiving a response.');
  });

  it('announces what each action changed in one sentence, the answer included', () => {
    render(<ObserverFigure />);
    const status = () => screen.getByRole('status').textContent;
    expect(status()).toBe('One header and the message list are watching. No run has started.');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the header' }));
    expect(status()).toBe("Header released its subscription. Runs started didn't change.");
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the header' }));
    expect(status()).toBe("Header subscribed and already says Receiving a response. Runs started didn't change.");
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show a second header' }));
    expect(status()).toBe("Second header subscribed and already says Receiving a response. Runs started didn't change.");
    fireEvent.click(screen.getByRole('button', { name: 'Finish the run' }));
    expect(status()).toBe('Answer saved: Suggestion 2: Cannon Beach. Still one run.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show a second header' }));
    expect(status()).toBe("Second header released its subscription. Runs started didn't change.");
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(status()).toBe('Reset. One header and the message list are watching. No run has started.');
  });

  it('resets', () => {
    render(<ObserverFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the header' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(headers()).toEqual(['Idle']);
    expect(events()).toEqual([]);
    expect(fact('Runs started')).toBe('0');
  });

  it('states its point in the caption', () => {
    render(<ObserverFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. Hide the header while the answer is on its way. The run doesn’t notice: a header only subscribes and releases.',
    );
  });
});
