import { basicCatalogId } from '@threadplane/a2ui';
import { render, act } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createA2uiRuntime } from '@threadplane/a2ui';
import { A2uiSurface } from './index';
it('streams the missing child without replacing a mounted field', () => {
  const runtime = createA2uiRuntime();
  const surfaceId = 's';
  runtime.apply({
    version: '1.0',
    createSurface: {
      catalogId: basicCatalogId,
      surfaceId,
      components: [
        { id: 'root', component: 'Column', children: ['guest', 'title'] },
        {
          id: 'guest',
          component: 'TextField',
          value: { '@path': '/guest' },
          label: 'Name',
        },
      ],
    },
  });
  const ui = render(<A2uiSurface runtime={runtime} surfaceId={surfaceId} />);
  const field = ui.getByLabelText('Name');
  act(() =>
    runtime.apply({
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [{ id: 'title', component: 'Text', text: 'Trip' }],
      },
    })
  );
  expect(ui.getByLabelText('Name')).toBe(field);
  expect(ui.container.textContent).toContain('Trip');
  ui.unmount();
  runtime.dispose();
});
