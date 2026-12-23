// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AnswerOnceFigure } from './AnswerOnceFigure';
import { agUiApprovalsScenario as s } from './scenario';
import { TwoWiresFigure } from './TwoWiresFigure';

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('TwoWiresFigure', () => {
  it('shows both envelopes and one receipt for each answer', () => {
    render(<TwoWiresFigure />);
    for (const answer of s.answers) {
      fireEvent.click(screen.getByRole('radio', { name: answer.label }));
      for (const wire of s.wires)
        expect(within(screen.getByRole('region', { name: wire.path })).getByText(wire.answers[answer.id])).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain(s.receipts[answer.id].replaceAll('`', ''));
    }
  });
});

describe('AnswerOnceFigure', () => {
  const heard = () => within(screen.getByRole('region', { name: 'What the server hears' }));

  it('opens with a typed answer that sent nothing', () => {
    render(<AnswerOnceFigure />);
    expect(heard().getByText(s.presses.typed.label)).toBeTruthy();
    expect(heard().getByText(s.requests[0])).toBeTruthy();
  });

  it('sends one answer, however often the reader presses', () => {
    render(<AnswerOnceFigure />);
    press('Edit');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save $40' }));
    expect(heard().getByText(s.requests[0])).toBeTruthy();
    press('Save $40');
    expect(heard().getByText(s.requests[1])).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Answer again' }));
    press('Answer again');
    press('Answer again');
    expect(heard().getByText(s.requests[1])).toBeTruthy();
    expect(heard().getAllByRole('listitem')).toHaveLength(5);
    press('Start over');
    expect(heard().queryAllByRole('listitem')).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Issue refund' }));
  });
});
