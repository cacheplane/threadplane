// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { OneContractFigure } from './OneContractFigure';

const file = (name: 'app.config.ts' | 'app.component.ts') =>
  screen.getByRole('region', { name }).querySelector('pre')?.textContent ?? '';

describe('OneContractFigure', () => {
  it('starts on LangGraph', () => {
    render(<OneContractFigure />);
    expect(
      screen
        .getByRole('radio', { name: 'LangGraph' })
        .getAttribute('aria-checked')
    ).toBe('true');
    expect(file('app.config.ts')).toContain("from '@threadplane/langgraph'");
    expect(file('app.config.ts')).toContain("assistantId: 'your-graph-name'");
  });

  it('changes the adapter imports and providers, and keeps the component body', () => {
    render(<OneContractFigure />);
    const body = () => file('app.component.ts').split('@Component')[1];
    const before = body();
    expect(file('app.component.ts')).toContain(
      "import { injectAgent } from '@threadplane/langgraph';"
    );
    fireEvent.click(screen.getByRole('radio', { name: 'AG-UI' }));
    expect(file('app.config.ts')).toContain(
      "import { provideAgent } from '@threadplane/ag-ui';"
    );
    expect(file('app.config.ts')).toContain(
      "provideAgent({ url: 'https://your.agent.endpoint' })"
    );
    expect(file('app.config.ts')).not.toContain('assistantId');
    expect(file('app.config.ts')).not.toContain('injectAgent');
    expect(file('app.component.ts')).toContain(
      "import { injectAgent } from '@threadplane/ag-ui';"
    );
    expect(file('app.component.ts')).toContain(
      "import { ChatComponent } from '@threadplane/chat';"
    );
    expect(body()).toBe(before);
  });

  it('announces the switch once, in a status region', () => {
    render(<OneContractFigure />);
    fireEvent.click(screen.getByRole('radio', { name: 'AG-UI' }));
    expect(screen.getByRole('status').textContent).toBe(
      'The AG-UI adapter is provided. The component body is unchanged.'
    );
    expect(
      document.querySelectorAll('[aria-live], [role="status"]')
    ).toHaveLength(1);
  });

  it('moves with the arrow keys', () => {
    render(<OneContractFigure />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'LangGraph' }), {
      key: 'ArrowRight',
    });
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'AG-UI' })
    );
  });

  it('lists the contract the component binds', () => {
    render(<OneContractFigure />);
    const members = document.querySelector(
      '.blog-contract-members'
    ) as HTMLElement;
    for (const name of [
      'messages',
      'status',
      'isLoading',
      'error',
      'toolCalls',
      'state',
      'submit',
      'stop',
      'retry',
      'regenerate',
      'events$',
    ]) {
      expect(within(members).getByText(name)).toBeTruthy();
    }
  });

  it('states its point in the caption', () => {
    render(<OneContractFigure />);
    expect(document.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. Switch the backend and the adapter imports and providers change. The component body is unchanged.'
    );
  });
});
