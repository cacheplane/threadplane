// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CredentialHopFigure } from './CredentialHopFigure';

const radio = (name: string) => screen.getByRole('radio', { name });
const request = () => screen.getByRole('region', { name: 'The request' });

describe('CredentialHopFigure', () => {
  it('starts on the same-origin route that adds the key on the server', () => {
    render(<CredentialHopFigure />);
    expect(radio('Through your same-origin route').getAttribute('aria-checked')).toBe('true');
    expect(request().textContent).toContain('x-api-key');
    expect(screen.getByRole('status').textContent).toContain('The browser never had it.');
  });

  it('straight to the deployment, the browser has no key to send', () => {
    render(<CredentialHopFigure />);
    fireEvent.click(radio('Straight to the deployment'));
    expect(request().textContent).toContain('apiKey: null');
    expect(screen.getByRole('status').textContent).toContain('refuses the run');
  });

  it('a per-user token goes out in defaultHeaders', () => {
    render(<CredentialHopFigure />);
    fireEvent.click(radio('With a per-user token'));
    expect(screen.getByRole('region', { name: 'The session' }).textContent).toContain('defaultHeaders');
  });
});
