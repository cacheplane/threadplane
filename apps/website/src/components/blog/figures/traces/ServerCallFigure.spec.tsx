// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ServerCallFigure } from './ServerCallFigure';
import { tracesScenario } from './scenario';

const output = () => document.querySelector('.blog-code-result-output') as HTMLElement;

describe('ServerCallFigure', () => {
  it("shows each case's kind and airline-search count from the scenario", () => {
    render(
      <ServerCallFigure>
        <pre>{'async function runSearch() {}'}</pre>
      </ServerCallFigure>,
    );
    for (const serverCase of tracesScenario.serverCases) {
      fireEvent.click(screen.getByRole('radio', { name: serverCase.label }));
      expect(output().textContent).toContain(serverCase.expect.kind);
      expect(output().querySelector('[data-field="searches"]')?.textContent).toBe(String(serverCase.expect.searches));
      expect(output().querySelector('[data-field="sends"]')?.textContent).toBe(JSON.stringify(serverCase.raw));
    }
    expect(output().querySelector('[data-field="query"]')?.textContent).toBe('to=PWM after=18:00');
    expect(document.querySelector('.blog-code-result-code pre')?.textContent).toBe('async function runSearch() {}');
  });
});
