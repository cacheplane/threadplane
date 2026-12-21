// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PressFigure } from './PressFigure';

const radio = (name: string) => screen.getByRole('radio', { name });

describe('PressFigure', () => {
  it('starts on the json-render button, unpressed', () => {
    render(<PressFigure />);
    expect(radio('json-render').getAttribute('aria-checked')).toBe('true');
    expect(
      document.querySelector('.blog-chart-sent code')?.textContent
    ).toContain('"action": "saveTrip"');
    expect(screen.getByRole('button', { name: 'Save trip' })).toBeTruthy();
    // The point is readable before any press, and without JavaScript.
    expect(document.querySelector('.blog-press-goes')?.textContent).toBe(
      'A press goes to your saveTrip handler, in the browser.'
    );
  });

  it('names where an A2UI press goes before it happens', () => {
    render(<PressFigure />);
    fireEvent.click(radio('A2UI'));
    expect(document.querySelector('.blog-press-goes')?.textContent).toBe(
      'A press goes back to the agent, as the next message.'
    );
  });

  it('can be pressed again, and focus returns to the result each time', () => {
    render(<PressFigure />);
    const button = screen.getByRole('button', { name: 'Save trip' });
    fireEvent.click(button);
    button.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    const result = screen.getByRole('group', {
      name: 'Your saveTrip handler ran and the status now reads Saved.',
    });
    expect(document.activeElement).toBe(result);
    expect(screen.getAllByRole('group')).toHaveLength(1);
  });

  it('a json-render press calls your handler and moves focus to the result', () => {
    render(<PressFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    const result = screen.getByRole('group', {
      name: 'Your saveTrip handler ran and the status now reads Saved.',
    });
    expect(document.activeElement).toBe(result);
    expect(result.textContent).toContain(
      'saveTrip({ destination: "Portland", source: "editor" })'
    );
    expect(result.textContent).toContain('The agent hears nothing');
  });

  it('an A2UI press sends the action to the agent', () => {
    render(<PressFigure />);
    fireEvent.click(radio('A2UI'));
    expect(
      document.querySelector('.blog-chart-sent code')?.textContent
    ).toContain('"name": "bookingSubmit"');
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    const result = screen.getByRole('group', {
      name: 'The action went to the agent, which answers with the results surface.',
    });
    expect(document.activeElement).toBe(result);
    expect(result.textContent).toContain('"origin": [');
    expect(result.textContent).toContain('search_flights');
  });

  it('switching contracts starts unpressed again', () => {
    render(<PressFigure />);
    fireEvent.click(screen.getByRole('button', { name: 'Save trip' }));
    fireEvent.click(radio('A2UI'));
    expect(screen.getByRole('button', { name: 'Search flights' })).toBeTruthy();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('states its point in the caption', () => {
    render(<PressFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. A json-render press runs your handler. An A2UI press goes back to the agent, which decides what happens next.'
    );
  });
});
