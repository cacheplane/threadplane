// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';
import { CodeResult, type CodeCase } from './CodeResult';

const cases: CodeCase[] = [
  { id: 'friday', label: 'Friday’s call', lines: [9, 12, 13], result: <p>invalid-input · 0 searches</p> },
  { id: 'blank', label: 'Blank destination', lines: [15, 16], result: <p>choose-airport · 0 searches</p> },
  { id: 'maine', label: 'Maine picked', lines: [15, 19], result: <p>results · 1 search</p> },
];
const code = <pre>const answer = 42;</pre>;
const bands = () =>
  [...document.querySelectorAll<HTMLElement>('.blog-code-hl')].map((band) => band.style.getPropertyValue('--hl-line'));

describe('CodeResult', () => {
  it('shows the first case on the server', () => {
    const html = renderToString(<CodeResult label="Calls to runSearch" cases={cases}>{code}</CodeResult>);
    expect(html).toContain('invalid-input · 0 searches');
    expect(html).not.toContain('choose-airport');
  });

  it('switches case with the arrow keys and moves the highlight', () => {
    render(<CodeResult label="Calls to runSearch" cases={cases}>{code}</CodeResult>);
    expect(bands()).toEqual(['9', '12', '13']);
    const first = screen.getByRole('radio', { name: 'Friday’s call' });
    expect(first.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const blank = screen.getByRole('radio', { name: 'Blank destination' });
    expect(blank.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(blank);
    expect(screen.getByText('choose-airport · 0 searches')).toBeTruthy();
    expect(bands()).toEqual(['15', '16']);
    fireEvent.keyDown(blank, { key: 'End' });
    expect(screen.getByRole('radio', { name: 'Maine picked' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Friday’s call' }).getAttribute('aria-checked')).toBe('true');
  });

  it('switches case on click', () => {
    render(<CodeResult label="Calls to runSearch" cases={cases}>{code}</CodeResult>);
    fireEvent.click(screen.getByRole('radio', { name: 'Maine picked' }));
    expect(screen.getByText('results · 1 search')).toBeTruthy();
  });

  it('leaves the code it wraps unchanged', () => {
    render(<CodeResult label="Calls to runSearch" cases={cases}>{code}</CodeResult>);
    expect(document.querySelector('.blog-code-result-code pre')?.textContent).toBe('const answer = 42;');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getAllByRole('radio').filter((radio) => radio.tabIndex === 0)).toHaveLength(1);
  });
});
