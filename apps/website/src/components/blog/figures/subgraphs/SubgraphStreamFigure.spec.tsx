// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SubgraphStreamFigure } from './SubgraphStreamFigure';

const bubbles = () => Array.from(document.querySelectorAll('.blog-subgraph-bubble')).map((li) => li.getAttribute('data-role'));
const hasBrief = () => document.querySelector('.blog-subgraph-bubble[data-brief]') !== null;
const subagents = () => screen.getByText('subagents()', { selector: 'dt code' }).closest('div')?.querySelector('dd')?.textContent;

describe('SubgraphStreamFigure', () => {
  it('opens on the finished run, with the brief kept out of the transcript', () => {
    render(<SubgraphStreamFigure />);
    expect(screen.getByRole('radio', { name: /The stream closes/ }).getAttribute('aria-checked')).toBe('true');
    expect(bubbles()).toEqual(['user', 'assistant']);
    expect(hasBrief()).toBe(false);
    expect(subagents()).toBe('research · complete · 1 message');
  });

  it('puts the child’s tokens on its subagents() entry, not the transcript', () => {
    render(<SubgraphStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: /messages\|research/ }));
    expect(bubbles()).toEqual(['user']);
    expect(subagents()).toBe('research · running · 1 message');
  });

  it('keeps the run going after the child’s terminal values', () => {
    render(<SubgraphStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: /values\|research/ }));
    expect(screen.getByText(/a namespaced event never ends it/)).toBeTruthy();
    expect(screen.getByText("'running'")).toBeTruthy();
  });

  it('shows the brief in the transcript when the child shares messages', () => {
    render(<SubgraphStreamFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'Child shares messages (a sketch)' }));
    expect(bubbles()).toEqual(['user', 'assistant', 'assistant']);
    expect(hasBrief()).toBe(true);
  });

  it('announces each frame in one polite region', () => {
    const { container } = render(<SubgraphStreamFigure />);
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(1);
  });
});
