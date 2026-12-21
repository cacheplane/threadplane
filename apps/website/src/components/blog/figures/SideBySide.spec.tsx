// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { render, screen, within } from '@testing-library/react';
import { SideBySide, SideBySidePane } from './SideBySide';

const pair = (
  <SideBySide label="The session factory in both frameworks">
    <SideBySidePane label="React">
      <pre>createSession(react)</pre>
    </SideBySidePane>
    <SideBySidePane label="Angular">
      <pre>createSession(angular)</pre>
    </SideBySidePane>
  </SideBySide>
);

describe('SideBySide', () => {
  it('renders every pane on the server, with no script', () => {
    const html = renderToString(pair);
    expect(html).toContain('createSession(react)');
    expect(html).toContain('createSession(angular)');
    expect(html).not.toContain('<script');
  });

  it('names the group and each pane for assistive technology', () => {
    render(pair);
    const group = screen.getByRole('group', { name: 'The session factory in both frameworks' });
    expect(within(group).getByRole('group', { name: 'React' }).textContent).toContain('createSession(react)');
    expect(within(group).getByRole('group', { name: 'Angular' }).textContent).toContain('createSession(angular)');
  });

  it('shows each label once, as a visual heading the group name already reads', () => {
    render(pair);
    const labels = [...document.querySelectorAll('.blog-side-by-side-label')];
    expect(labels.map((label) => label.textContent)).toEqual(['React', 'Angular']);
    expect(labels.every((label) => label.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});
