import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { getSitemapRoutes } from '../../../lib/site-metadata';
import StrandsPage, { metadata } from './page';
vi.mock('server-only', () => ({}));

it('exposes a canonical Strands guide with runnable clients and a FastAPI path', () => {
  render(<StrandsPage />);
  const path = '/integrations/strands-agents';
  expect(metadata.alternates?.canonical?.toString()).toContain(path);
  expect(getSitemapRoutes()).toContain(path);
  for (const name of ['Run locally', 'Connect your agent']) {
    const target = screen.getByRole('link', { name }).getAttribute('href');
    expect(target && document.querySelector(target)).toBeTruthy();
  }
  for (const name of ['Angular', 'React', 'TypeScript']) {
    expect(
      screen
        .getByRole('link', { name: new RegExp('Open ' + name) })
        .getAttribute('href')
    ).toMatch(/aws-strands|examples\/strands/);
  }
  expect(
    screen
      .getByRole('link', { name: /Deploy with Bedrock/ })
      .getAttribute('href')
  ).toBe('/docs/angular/runtimes/aws-strands/agentcore');
  expect(screen.getByLabelText('FastAPI server.py').textContent).toContain(
    'add_strands_fastapi_endpoint'
  );
  for (const path of ['/guest-angular.html', '/guest-react.html']) {
    expect(screen.getByText(path).closest('section')?.id).toBe('guest-form');
  }
  expect(
    screen.getByRole('link', { name: 'shared client' }).getAttribute('href')
  ).toMatch(/examples\/strands\/src\/guest\.ts$/);
  expect(
    screen.getByLabelText('Install the TypeScript session').textContent
  ).toBe(
    'npm install --save-exact @threadplane/ag-ui@0.4.0 @threadplane/core@0.4.0'
  );
});

it('installs the bridge versions exercised by the starter', () => {
  render(<StrandsPage />);
  const pins = readFileSync(
    resolve(
      import.meta.dirname,
      '../../../../../../examples/strands/requirements.txt'
    ),
    'utf8'
  )
    .trim()
    .split(/\s+/)
    .filter((pin) => !pin.startsWith('ag-ui-a2ui-toolkit=='));
  expect(screen.getByLabelText('Install the bridge').textContent).toBe(
    'uv pip install ' + pins.join(' ')
  );
});

it('shows a receipt only after checking a lost reply and resets the simulation', () => {
  render(<StrandsPage />);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  const status = screen.getByRole('status');
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Simulate a lost response' })
  );
  click('Decline');
  expect(status.textContent).toContain('Outcome unknown');
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  click('Check receipt');
  expect(status.textContent).toContain('Declined');
  click('Try again');
  expect(status.textContent).toContain('Paused');
  click('Approve');
  expect(status.textContent).toContain('Booked');
});
