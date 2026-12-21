// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DoorsFigure } from './DoorsFigure';

const hops = () =>
  [...document.querySelectorAll('.blog-doors-hop')].map(
    (el) => el.textContent ?? ''
  );

describe('DoorsFigure', () => {
  it('starts on AG-UI with the whole conversation in your app', () => {
    render(<DoorsFigure />);
    expect(
      screen
        .getByRole('radio', { name: 'AG-UI: your assistant' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(hops()).toHaveLength(5);
    expect(hops()[1]).toContain('"TOOL_CALL_START"');
    expect(hops()[3]).toContain('"role": "tool"');
    expect(hops()[4]).toContain(
      "It's 68°F and sunny in San Francisco right now."
    );
    expect(document.querySelector('.blog-doors-sees')?.textContent).toContain(
      'the whole conversation'
    );
  });

  it('switching to WebMCP shows the browser agent asking, labelled as a sketch', () => {
    render(<DoorsFigure />);
    fireEvent.click(
      screen.getByRole('radio', { name: 'WebMCP: the browser’s agent' })
    );
    expect(hops()[0]).toContain('Registers get_weather');
    expect(hops()[2]).toContain('"location": "San Francisco"');
    expect(document.querySelector('.blog-doors-note')?.textContent).toMatch(
      /^A sketch/
    );
    expect(screen.getByRole('status').textContent).toBe(
      'Showing get_weather offered to the browser’s agent over WebMCP.'
    );
  });

  it('reads each hop as from, to', () => {
    render(<DoorsFigure />);
    expect(document.querySelector('.blog-doors-route')?.textContent).toBe(
      '1Your app→toYour agent'
    );
  });

  it('states its point in the caption', () => {
    render(<DoorsFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. The same get_weather function runs in your page either way. What changes is whose agent asks for it, and who sees the conversation.'
    );
  });
});
