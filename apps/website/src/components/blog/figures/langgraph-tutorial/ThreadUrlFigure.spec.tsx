// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThreadUrlFigure } from './ThreadUrlFigure';
import { langGraphScenario as s } from './scenario';

const url = () => document.querySelector('.blog-threads-url')?.textContent;
const sidebarRows = () =>
  within(screen.getByRole('group', { name: 'Sidebar' })).queryAllByRole(
    'listitem'
  );
const status = () => screen.getByRole('status').textContent ?? '';

describe('ThreadUrlFigure', () => {
  it('opens on selecting the first conversation: signal, URL and chat together, also without JavaScript', () => {
    const html = renderToString(<ThreadUrlFigure />);
    expect(html).toContain('<span>/' + s.ids.juniper + '</span>');
    expect(html).toContain('aria-current="true">Juniper word memory');
    expect(html).toContain('Got it: juniper.');
    render(<ThreadUrlFigure />);
    expect(url()).toBe('localhost:4200/' + s.ids.juniper);
    expect(sidebarRows().map((row) => row.textContent)).toEqual([
      'Grey cat name ideas',
      'Juniper word memory',
    ]);
    expect(sidebarRows()[1].getAttribute('aria-current')).toBe('true');
    expect(screen.getByText('Got it: juniper.')).toBeTruthy();
    expect(status()).toContain('Select the first conversation');
  });

  it('ends on a stale link sent back to /', () => {
    render(<ThreadUrlFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }));
    expect(url()).toBe('localhost:4200/');
    expect(screen.getByText('null')).toBeTruthy();
    expect(screen.getByText('New conversation')).toBeTruthy();
    expect(status()).toContain('Open a deleted thread’s link');
  });

  it('lists every move, with the current one marked', () => {
    render(<ThreadUrlFigure />);
    const moves = within(
      screen.getByRole('list', { name: 'Moves' })
    ).getAllByRole('listitem');
    expect(moves.map((move) => move.textContent)).toEqual(
      s.steps.map((step) => step.action)
    );
    expect(
      moves.find((move) => move.getAttribute('aria-current') === 'step')
        ?.textContent
    ).toBe('Select the first conversation');
  });

  it('starts over on an empty app, then the first message stamps the URL before the sidebar has a row', () => {
    render(<ThreadUrlFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(url()).toBe('localhost:4200/');
    expect(screen.getByText('No conversations yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }));
    expect(url()).toBe('localhost:4200/' + s.ids.juniper);
    expect(sidebarRows()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }));
    expect(sidebarRows().map((row) => row.textContent)).toEqual([
      'Juniper word memory',
    ]);
    expect(sidebarRows()[0].getAttribute('aria-current')).toBe('true');
  });

  it('moves focus to Next move after Start over disables itself', () => {
    render(<ThreadUrlFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Next move' })
    );
  });

  it('has a single status region', () => {
    render(<ThreadUrlFigure />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('labels the sketch in its caption', () => {
    render(<ThreadUrlFigure />);
    expect(document.querySelector('figcaption')?.textContent).toContain(
      'A sketch: the IDs, titles and replies are made up'
    );
  });
});
