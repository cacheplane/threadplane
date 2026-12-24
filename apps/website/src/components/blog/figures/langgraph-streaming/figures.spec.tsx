// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BufferedProxyFigure } from './BufferedProxyFigure';
import { LangGraphStreamFigure } from './LangGraphStreamFigure';
import { streamingScenario as s } from './scenario';

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('LangGraphStreamFigure', () => {
  it('opens on the finished run and steps from the start', () => {
    render(<LangGraphStreamFigure />);
    const angular = within(screen.getByRole('region', { name: 'What Angular sees' }));
    expect(angular.getByText('idle')).toBeTruthy();
    expect(angular.getByText(s.reply)).toBeTruthy();
    press('Start over');
    expect(angular.queryByText('Assistant')).toBeNull();
    for (let step = 0; step < 3; step++) press('Next event');
    expect(angular.getByText(s.chunks[0].trim())).toBeTruthy();
    expect(angular.getByText('running')).toBeTruthy();
    expect(angular.getByText('2')).toBeTruthy();
  });
});

describe('BufferedProxyFigure', () => {
  it('opens partway, where only one browser has text, and ends with both the same', () => {
    render(<BufferedProxyFigure />);
    const passing = within(screen.getByRole('region', { name: s.proxy.passing.label }));
    const buffering = within(screen.getByRole('region', { name: s.proxy.buffering.label }));
    expect(passing.getByText('Start at Powell’s Books on Saturday,')).toBeTruthy();
    expect(buffering.queryByText('Assistant')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(s.proxy.sent[3]);
    for (let step = 3; step < s.proxy.sent.length - 1; step++) press('Next chunk');
    for (const browser of [passing, buffering]) {
      expect(browser.getByText(s.reply)).toBeTruthy();
      expect(browser.queryByText(s.receiving)).toBeNull();
    }
  });
});
