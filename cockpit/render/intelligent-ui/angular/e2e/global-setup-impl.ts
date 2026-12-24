import type { FullConfig } from '@playwright/test';
import { preview } from 'vite';
import { resolve } from 'node:path';
export default async function setup(config: FullConfig) {
  const port = Number(new URL(String(config.projects[0].use.baseURL)).port);
  const framework = port === 4407 ? 'angular' : 'react';
  const server = await preview({
    configFile: false,
    root: resolve(config.rootDir, '../../../../..'),
    base: framework === 'react' ? '/render/intelligent-ui/react/' : '/',
    build: { outDir: 'dist/cockpit/render/intelligent-ui/' + framework },
    preview: { host: '127.0.0.1', port, strictPort: true },
  });
  return () => server.close();
}
