// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EndpointFigure } from './EndpointFigure';

const wire = (container: HTMLElement) => [...container.querySelectorAll('.blog-endpoint-wire code')].map((code) => code.textContent);

describe('EndpointFigure', () => {
  it('opens on the endpoint as written, with both issues', () => {
    const { container } = render(<EndpointFigure />);
    expect(wire(container)).toHaveLength(6);
    expect(screen.getByText('run-never-terminated')).toBeTruthy();
    expect(screen.getByText('unclosed-tool-call')).toBeTruthy();
    expect(screen.getByText('Accepts all 6 events')).toBeTruthy();
    expect(screen.getByText('The connection dropped. We could not confirm whether the request completed.')).toBeTruthy();
    expect(screen.getByText('No retry offered')).toBeTruthy();
  });

  it('switches to the fixed endpoint', () => {
    const { container } = render(<EndpointFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'With the fix' }));
    expect(wire(container).slice(-2)).toEqual(['TOOL_CALL_END', 'RUN_ERROR']);
    expect(container.querySelectorAll('.blog-endpoint-wire [data-added]')).toHaveLength(2);
    expect(screen.getByText('No issues')).toBeTruthy();
    expect(screen.getByText('Run outcome: error')).toBeTruthy();
    expect(screen.getByText('Retry response')).toBeTruthy();
  });

  it('moves between endpoints with the arrow keys', () => {
    render(<EndpointFigure />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'The endpoint as written' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'With the fix' }).getAttribute('aria-checked')).toBe('true');
  });
});
