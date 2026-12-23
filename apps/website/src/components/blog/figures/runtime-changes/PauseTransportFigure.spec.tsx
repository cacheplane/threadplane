// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PauseTransportFigure } from './PauseTransportFigure';

const radio = (name: string) => screen.getByRole('radio', { name });
const status = () => screen.getByRole('status');

describe('PauseTransportFigure', () => {
  it('starts on the LangGraph bridge under the default, where nothing can be approved', () => {
    render(<PauseTransportFigure />);
    expect(radio('LangGraph via the AG-UI bridge').getAttribute('aria-checked')).toBe('true');
    expect(radio("'protocol' (the default)").getAttribute('aria-checked')).toBe('true');
    expect(status().textContent).toContain('Observed, not answered');
    expect(document.querySelector('.blog-rt-evidence')).toBeNull();
  });

  it("'auto' answers the bridge's notice through forwardedProps.command", () => {
    render(<PauseTransportFigure />);
    fireEvent.click(radio("'auto'"));
    expect(status().textContent).toContain('Paused for approval');
    expect(document.querySelector('.blog-rt-evidence code')?.textContent).toContain('command: { resume: decision }');
  });

  it('a runtime that sends the protocol outcome is answered by the default', () => {
    render(<PauseTransportFigure />);
    fireEvent.click(radio('AWS Strands or Microsoft Agent Framework'));
    expect(status().textContent).toContain('Paused for approval');
    expect(document.querySelector('.blog-rt-evidence code')?.textContent).toContain('interruptId');
  });
});
