// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PauseReplayFigure } from './PauseReplayFigure';

const radio = (name: string) => screen.getByRole('radio', { name });
const sent = () => screen.getByRole('region', { name: 'What the runtime sent' });
const status = () => screen.getByRole('status');

describe('PauseReplayFigure', () => {
  it('starts on Strands before the fixes: a pause the session read as success', () => {
    render(<PauseReplayFigure />);
    expect(radio('AWS Strands').getAttribute('aria-checked')).toBe('true');
    expect(radio('Before the fixes').getAttribute('aria-checked')).toBe('true');
    expect(within(sent()).getAllByRole('listitem')).toHaveLength(9);
    expect(within(sent()).getByText('×12')).toBeTruthy();
    expect(status().textContent).toContain('Finished as a success');
    expect(document.querySelector('.blog-rt-evidence')).toBeNull();
  });

  it('says the before state was replayed, and the after state was recorded', () => {
    render(<PauseReplayFigure />);
    const source = () => screen.getByRole('region', { name: 'What the session did' }).querySelector('.blog-rt-source')?.textContent ?? '';
    expect(source()).toContain('Replayed through the adapter as it was before #888');
    expect(source()).toContain('strands-interrupt.sse');
    fireEvent.click(radio('After the fixes (Aug 31)'));
    expect(source()).not.toContain('Replayed');
  });

  it('after the fixes, Strands pauses and shows the recorded resume request', () => {
    render(<PauseReplayFigure />);
    fireEvent.click(radio('After the fixes (Aug 31)'));
    expect(status().textContent).toContain('Paused for approval');
    expect(document.querySelector('.blog-rt-evidence code')?.textContent).toContain('"chosen_label": "Tuesday 10:00"');
  });

  it('Mastra sends two pause signals and, before the fixes, paused again', () => {
    render(<PauseReplayFigure />);
    fireEvent.click(radio('Mastra'));
    expect(document.querySelectorAll('.blog-rt-wire li[data-pause]')).toHaveLength(2);
    expect(status().textContent).toContain('Paused, then paused again');
    expect(screen.getByText('mastra-reinterrupt.sse')).toBeTruthy();
  });

  it('names the runtime in the announcement, so a change of runtime is heard', () => {
    render(<PauseReplayFigure />);
    fireEvent.click(radio('Microsoft Agent Framework'));
    expect(status().textContent).toContain('Microsoft Agent Framework');
    expect(within(sent()).getByText('×103')).toBeTruthy();
  });

  it('each group has one tab stop and arrow keys move the choice', () => {
    render(<PauseReplayFigure />);
    const strands = radio('AWS Strands');
    strands.focus();
    fireEvent.keyDown(strands, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(radio('Microsoft Agent Framework'));
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toHaveLength(2);
  });
});
