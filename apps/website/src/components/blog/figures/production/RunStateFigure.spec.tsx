// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RunStateFigure } from './RunStateFigure';

const field = (name: string) =>
  screen.getByText(name, { selector: 'dt code' }).closest('div')?.querySelector('dd')?.textContent;

describe('RunStateFigure', () => {
  it('opens on the finished run, still waiting for approval', () => {
    render(<RunStateFigure />);
    expect(screen.getByRole('radio', { name: /RUN_FINISHED/ }).getAttribute('aria-checked')).toBe('true');
    expect(field('status()')).toBe("'idle'");
    expect(field('toolCalls()')).toBe('request_approval · pending');
    expect(field('interrupts()')).toBe('1 · input blocked for a decision');
  });

  it('shows the tool call streaming before its arguments parse', () => {
    render(<RunStateFigure />);
    fireEvent.click(screen.getByRole('radio', { name: /TOOL_CALL_START/ }));
    expect(field('status()')).toBe("'running'");
    expect(field('toolCalls()')).toBe('none yet (streaming)');
    expect(field('interrupts()')).toBe('none');
  });

  it('steps through the events with the arrow keys', () => {
    render(<RunStateFigure />);
    const last = screen.getByRole('radio', { name: /RUN_FINISHED/ });
    fireEvent.keyDown(last, { key: 'ArrowUp' });
    const interrupt = screen.getByRole('radio', { name: /on_interrupt/ });
    expect(document.activeElement).toBe(interrupt);
    expect(field('status()')).toBe("'running'");
    expect(screen.getByText('An approval card. The composer waits for your answer.')).toBeTruthy();
  });

  it('announces each step in one polite region', () => {
    const { container } = render(<RunStateFigure />);
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
  });
});
