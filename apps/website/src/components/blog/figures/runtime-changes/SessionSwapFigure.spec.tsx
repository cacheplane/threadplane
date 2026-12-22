// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SessionSwapFigure } from './SessionSwapFigure';

const config = () => screen.getByRole('region', { name: 'app.config.ts' });
const component = () => screen.getByRole('region', { name: 'app.component.ts' });
const changed = (region: HTMLElement) =>
  [...region.querySelectorAll('.blog-rt-line[data-changed]')].map((line) => line.textContent?.trim());

describe('SessionSwapFigure', () => {
  it('starts on LangGraph with its five differing lines marked', () => {
    render(<SessionSwapFigure />);
    expect(screen.getByRole('radio', { name: 'LangGraph' }).getAttribute('aria-checked')).toBe('true');
    expect(changed(config())).toEqual([
      "import { createSession } from '@threadplane/langgraph';",
      "apiUrl: 'https://your-langgraph-deployment',",
      "assistantId: 'your-graph-name',",
      'threadId: context.threadId,',
      'onThreadId: context.onThreadId,',
    ]);
    expect(within(config()).getByText('5 lines differ')).toBeTruthy();
  });

  it('switching to AG-UI changes the factory and leaves the component alone', () => {
    render(<SessionSwapFigure />);
    const before = component().textContent;
    fireEvent.click(screen.getByRole('radio', { name: 'AG-UI' }));
    expect(changed(config())[0]).toBe("import { createSession } from '@threadplane/ag-ui';");
    expect(component().textContent).toBe(before);
    expect(changed(component())).toEqual([]);
    expect(screen.getByRole('status').textContent).toBe(
      'The session comes from @threadplane/ag-ui. The component is unchanged.',
    );
  });

  it('keeps line breaks in the code text', () => {
    render(<SessionSwapFigure />);
    expect(config().querySelector('pre code')?.textContent?.split('\n').length).toBeGreaterThan(10);
  });
});
