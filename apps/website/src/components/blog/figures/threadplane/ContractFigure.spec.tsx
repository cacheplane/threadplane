// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContractFigure } from './ContractFigure';

const code = <pre>interface AgentSession {'{}'}</pre>;
const bands = () =>
  [...document.querySelectorAll<HTMLElement>('.blog-code-hl')].map((band) => band.style.getPropertyValue('--hl-line'));

describe('ContractFigure', () => {
  it('opens on watching a session in the server render', () => {
    const html = renderToString(<ContractFigure>{code}</ContractFigure>);
    expect(html).toContain('reads getSnapshot()');
    expect(html).toContain('interface AgentSession');
  });

  it('highlights the members each job uses', () => {
    render(<ContractFigure>{code}</ContractFigure>);
    expect(bands()).toEqual(['2', '3']);
    fireEvent.click(screen.getByRole('radio', { name: 'Recover' }));
    expect(bands()).toEqual(['7', '8']);
    expect(screen.getByText(/checkStatus\(\) reads what happened/)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Release' }));
    expect(bands()).toEqual(['9']);
  });

  it('states its point in the caption', () => {
    render(<ContractFigure>{code}</ContractFigure>);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 2. Every screen talks to the agent through these few members, whichever framework draws it.',
    );
  });
});
