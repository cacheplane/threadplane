import { it, expect } from 'vitest';
import { createA2uiRuntime } from '@threadplane/a2ui';
it('denies an agent-authored surface theme', () => {
  const runtime = createA2uiRuntime();
  expect(() =>
    runtime.apply({
      version: '1.0',
      createSurface: { surfaceId: 's', theme: { primaryColor: 'red' } },
    })
  ).toThrow();
  runtime.dispose();
});
