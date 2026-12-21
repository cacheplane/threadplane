// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ActivitySlotFigure } from './ActivitySlotFigure';

const regions = (side: string) =>
  within(screen.getByRole('group', { name: side }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.blog-slot-label')?.textContent);

describe('ActivitySlotFigure', () => {
  it('shows the default turn top to bottom', () => {
    render(<ActivitySlotFigure />);
    expect(regions('Without the template')).toEqual([
      'Reasoning pill',
      'Tool calls',
      'Tool views',
      'Markdown',
      'Generative UI',
      'A2UI surfaces',
      'Message actions',
    ]);
  });

  it('replaces only the first two regions with the template', () => {
    render(<ActivitySlotFigure />);
    expect(regions('With chatActivityTemplate')).toEqual([
      'Your chatActivityTemplate',
      'Tool views',
      'Markdown',
      'Generative UI',
      'A2UI surfaces',
      'Message actions',
    ]);
    const slot = document.querySelector('[data-slot="true"]') as HTMLElement;
    for (const name of [
      '$implicit',
      'index',
      'toolCalls',
      'subagents',
      'agent',
    ])
      expect(within(slot).getByText(name)).toBeTruthy();
  });

  it('states its point in the caption', () => {
    render(<ActivitySlotFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. The template takes over the reasoning pill and the tool calls. Everything after them still renders the way it did.'
    );
  });
});
