// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RoundTripFigure } from './RoundTripFigure';
import { ServerMistakesFigure } from './ServerMistakesFigure';
import { fullstackScenario as s } from './scenario';

describe('RoundTripFigure', () => {
  it('opens on the events and shows what each stop held', () => {
    const { container } = render(<RoundTripFigure />);
    const code = () => container.querySelector('pre')?.textContent;
    expect(code()).toContain('TEXT_MESSAGE_CONTENT');
    s.stops.forEach((stop, index) => {
      fireEvent.click(screen.getAllByRole('radio')[index]);
      expect(code()).toBe(stop.code);
    });
  });
});

describe('ServerMistakesFigure', () => {
  it('opens on the mistake the snapshot hides, then shows the others', () => {
    const { container } = render(<ServerMistakesFigure />);
    const before = within(screen.getByRole('region', { name: 'While it streams' }));
    const after = within(screen.getByRole('region', { name: 'After the stream closes' }));
    expect(before.getAllByText('Assistant')).toHaveLength(6);
    expect(after.getAllByText('Assistant')).toHaveLength(1);
    for (const mistake of s.mistakes) {
      fireEvent.click(screen.getByRole('radio', { name: mistake.label }));
      expect(before.queryAllByText('Assistant')).toHaveLength(mistake.streaming.rows.length);
      if (mistake.ended.error) expect(after.getByText(mistake.ended.error)).toBeTruthy();
      expect(container.querySelectorAll('[data-wrong]')).toHaveLength(mistake.events.filter(({ wrong }) => wrong).length);
    }
  });
});
