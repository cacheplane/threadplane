// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { frameworkPreference } from '../../lib/framework-preference';
import { INSTALL_OPTIONS } from '../../lib/positioning';

const trackCtaClickMock = vi.hoisted(() => vi.fn());
const trackMock = vi.hoisted(() => vi.fn());
const writeTextMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const observeCopy = vi.hoisted(() => vi.fn());
vi.mock('../../lib/growth/website-collector', () => ({
  observeInstallCopy: observeCopy,
}));
vi.mock('../../lib/analytics/client', () => ({
  trackCtaClick: trackCtaClickMock,
  track: trackMock,
}));
vi.mock('../ui/Button', () => ({
  Button: ({
    children,
    href,
    onClick,
  }: {
    children: React.ReactNode;
    href?: string;
    onClick?: () => void;
  }) =>
    href ? (
      <a href={href} onClick={(event) => { event.preventDefault(); onClick?.(); }}>
        {children}
      </a>
    ) : (
      <button onClick={onClick}>{children}</button>
    ),
}));

beforeEach(() => {
  frameworkPreference.setPreference('angular');
  trackCtaClickMock.mockClear();
  trackMock.mockClear();
  writeTextMock.mockClear();
  observeCopy.mockClear();
  Object.assign(navigator, { clipboard: { writeText: writeTextMock } });
});

describe('InstallDialog', () => {
  it('continues with the selected framework across dialog instances', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    frameworkPreference.setPreference('react');
    render(<InstallDialog open onClose={vi.fn()} />);
    expect(screen.getByRole('tab', { name: 'React' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Angular' }));
    expect(frameworkPreference.getSnapshot()).toBe('angular');
  });

  it('copies the full React command and links to the selected quickstart', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'React' }));
    expect(
      screen.getByRole('tab', { name: 'React' }).getAttribute('aria-selected')
    ).toBe('true');
    const base = 'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0';
    for (const [label, adapter] of [
      ['Try without a backend', ''],
      ['LangGraph', 'langgraph'],
      ['AG-UI', 'ag-ui'],
    ]) {
      fireEvent.click(screen.getByRole('radio', { name: label }));
      const command = adapter ? `${base} @threadplane/${adapter}@0.4.0` : base;
      expect(screen.getByTestId('install-command').textContent).toBe(command);
      expect(screen.getByRole('link', { name: /React quickstart/ }).getAttribute('href')).toBe(
        `/docs/react/${adapter ? adapter + '/' : ''}getting-started/quickstart`
      );
      fireEvent.click(screen.getByRole('button', { name: 'Copy install command' }));
      await waitFor(() => expect(observeCopy).toHaveBeenLastCalledWith(command));
      expect(writeTextMock).toHaveBeenLastCalledWith(command);
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Angular' }));
    expect(screen.getByTestId('install-command').textContent).toBe(
      INSTALL_OPTIONS[2].command
    );
  });

  it('switches frameworks by keyboard and keeps setup details optional', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    const angular = screen.getByRole('tab', { name: 'Angular' });
    angular.focus();
    fireEvent.keyDown(angular, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'React' })
    );
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    const details = screen.getByText('See Angular setup').closest('details');
    expect(details?.open).toBe(false);
  });

  it('injects the agent from @threadplane/angular whichever backend is selected', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    for (const name of ['LangGraph', 'AG-UI']) {
      fireEvent.click(screen.getByRole('radio', { name }));
      const component = screen.getByTestId('install-component').textContent;
      expect(component).toContain(
        "import { injectAgent } from '@threadplane/angular'"
      );
      expect(component).not.toContain("from '@threadplane/ag-ui'");
      expect(component).not.toContain("from '@threadplane/langgraph'");
    }
  });
  it('records both attempts but only one successful write in Growth and PostHog', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    writeTextMock.mockRejectedValueOnce(new Error('blocked'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy install command' })
    );
    await waitFor(() => expect(writeTextMock).toHaveBeenCalled());
    expect(observeCopy).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy install command' })
    );
    await waitFor(() =>
      expect(observeCopy).toHaveBeenCalledWith(INSTALL_OPTIONS[0].command)
    );
    expect(trackCtaClickMock).toHaveBeenCalledTimes(2);
    expect(trackMock.mock.calls).toEqual([
      ['marketing:install_command_copied', {
        cta_id: 'hero_install',
        surface: 'home',
        adapter: 'fake',
        framework: 'angular',
      }],
    ]);
  });
  it('opens on the fake-agent variant and shows its command and snippet', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Install Threadplane' });
    const radios = within(dialog).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(within(dialog).getByTestId('install-command').textContent).toBe(
      INSTALL_OPTIONS[0].command
    );
    expect(within(dialog).getByTestId('install-snippet').textContent).toContain(
      'provideFakeAgent'
    );
    expect(
      within(dialog)
        .getByRole('link', { name: /Open the full quickstart/ })
        .getAttribute('href')
    ).toBe(INSTALL_OPTIONS[0].quickstartHref);
  });

  it('switching to AG-UI swaps command, snippet and quickstart link, and tracks the toggle', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'AG-UI' }));
    expect(screen.getByTestId('install-command').textContent).toBe(
      INSTALL_OPTIONS[2].command
    );
    expect(screen.getByTestId('install-snippet').textContent).toContain(
      '@threadplane/ag-ui'
    );
    expect(
      screen
        .getByRole('link', { name: /Open the full quickstart/ })
        .getAttribute('href')
    ).toBe(INSTALL_OPTIONS[2].quickstartHref);
  });

  it('arrow keys move the radio selection', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    const first = screen.getByRole('radio', { name: 'Try without a backend' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(
      screen
        .getByRole('radio', { name: 'LangGraph' })
        .getAttribute('aria-checked')
    ).toBe('true');
  });

  it('copy writes the visible command and fires hero_install with the adapter', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'LangGraph' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy install command' })
    );
    expect(writeTextMock).toHaveBeenCalledWith(INSTALL_OPTIONS[1].command);
    expect(trackCtaClickMock).toHaveBeenCalledWith(
      expect.objectContaining({
        cta_id: 'hero_install',
        adapter: 'langgraph',
        surface: 'home',
        track: 'developer',
      })
    );
    expect(await screen.findByText(/Copied/)).toBeTruthy();
  });

  it('quickstart link fires hero_quickstart with the adapter', async () => {
    const { InstallDialog } = await import('./InstallDialog');
    render(<InstallDialog open onClose={vi.fn()} />);
    fireEvent.click(
      screen.getByRole('link', { name: /Open the full quickstart/ })
    );
    expect(trackCtaClickMock).toHaveBeenCalledWith(
      expect.objectContaining({ cta_id: 'hero_quickstart', adapter: 'fake' })
    );
  });
});
