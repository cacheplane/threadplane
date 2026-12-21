// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SameCardFigure } from './SameCardFigure';

const radio = (name: string) => screen.getByRole('radio', { name });
const arrives = () => screen.getByRole('region', { name: 'What arrives' });
const renders = () => screen.getByRole('region', { name: 'What renders' });

describe('SameCardFigure', () => {
  it('starts on json-render with the spec and the state it binds to', () => {
    render(<SameCardFigure />);
    expect(radio('json-render').getAttribute('aria-checked')).toBe('true');
    const code = arrives().textContent ?? '';
    expect(code).toContain('"stat_card"');
    expect(code).toContain('"$state": "/on_time/value"');
    expect(code).toContain('"value": "84.2%"');
    expect(within(renders()).getByText('84.2%')).toBeTruthy();
    expect(within(renders()).getByText('+1.4%')).toBeTruthy();
  });

  it('switching to A2UI shows three messages and the same card', () => {
    render(<SameCardFigure />);
    fireEvent.click(radio('A2UI'));
    const blocks = within(arrives()).getAllByText(/^Message \d · /);
    expect(blocks.map((b) => b.textContent)).toEqual([
      'Message 1 · createSurface',
      'Message 2 · updateComponents',
      'Message 3 · updateDataModel',
    ]);
    expect(arrives().textContent).toContain('"@path": "/on_time/value"');
    expect(within(renders()).getByText('84.2%')).toBeTruthy();
    expect(renders().textContent).toContain('updateDataModel');
  });

  it('announces the switch once, in a status region', () => {
    render(<SameCardFigure />);
    const status = screen.getByRole('status');
    fireEvent.click(radio('A2UI'));
    expect(status.textContent).toBe(
      'Showing the card as three A2UI messages for one surface.'
    );
  });

  it('states its point in the caption', () => {
    render(<SameCardFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. The same card in both contracts. What changes is who owns the words it’s written in and where its numbers live.'
    );
  });
});
