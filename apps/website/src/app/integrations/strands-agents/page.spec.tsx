import { render, screen } from '@testing-library/react';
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
