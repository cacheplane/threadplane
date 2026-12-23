import { defineConfig } from '@playwright/test';
export default defineConfig({
  webServer: [
    {
      command:
        'uv run --no-project --python 3.12 --with-requirements requirements.txt uvicorn server:app --port 5491',
      url: 'http://127.0.0.1:5491/openapi.json',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5492',
      reuseExistingServer: !process.env.CI,
    },
  ],
  workers: 1,
  timeout: 60000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://localhost:5492',
    viewport: { width: 375, height: 760 },
  },
});
