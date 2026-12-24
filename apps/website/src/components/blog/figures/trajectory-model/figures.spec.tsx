// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AskTheRunFigure } from './AskTheRunFigure';
import { countAnswers, QuestionPickerFigure } from './QuestionPickerFigure';
import { trajectoryScenario as s } from './scenario';

describe('AskTheRunFigure', () => {
  it('opens on the question that points at the search', () => {
    const { container } = render(<AskTheRunFigure />);
    const quoted = container.querySelectorAll('[data-quoted]');
    expect(quoted).toHaveLength(1);
    expect(quoted[0].textContent).toContain('search_flights');
    expect(container.querySelector('.blog-trajectory-value')?.textContent).toBe('noul 0.01');
  });

  it('shows each question’s answer and evidence', () => {
    const { container } = render(<AskTheRunFigure />);
    for (const item of s.asked) {
      fireEvent.click(screen.getByRole('radio', { name: item.label }));
      expect(container.querySelector('.blog-trajectory-value')?.textContent).toBe(`${item.type} ${item.answer}`);
      expect(container.querySelectorAll('[data-quoted]')).toHaveLength(item.evidence.length);
    }
  });
});

describe('QuestionPickerFigure', () => {
  it('opens on the vague question with all 39 conversations', () => {
    const { container } = render(<QuestionPickerFigure />);
    expect(screen.getByRole('radio', { name: 'Did it guess?' }).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelectorAll('.blog-trajectory-dot')).toHaveLength(39);
    expect(container.querySelector('.blog-trajectory-count')?.textContent).toBe('14 yes');
  });

  it('separates the guesses once the two questions are combined', () => {
    const { container } = render(<QuestionPickerFigure />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Did it guess?' }), { key: 'End' });
    expect(document.activeElement?.textContent).toBe(s.combined.label);
    const counts = [...container.querySelectorAll('.blog-trajectory-count')].map((node) => node.textContent);
    expect(counts).toEqual(['14 guessed', '8 guessed', '7 fine', '7 fine', '3 fine']);
    expect(screen.getByRole('status').textContent).toBe(s.combined.verdict);
  });

  it('counts the answers it isn’t sure about', () => {
    expect(countAnswers([0.9, 0.5, 0.1], ['No', 'Yes'])).toBe('1 yes, 1 unsure, 1 no');
  });
});
