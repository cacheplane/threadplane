import { render, cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { it, expect, afterEach } from 'vitest';
import { basicCatalogId, createA2uiRuntime } from '@threadplane/a2ui';
import { A2uiSurface, a2uiBasicCatalog } from './index';
afterEach(cleanup);
const surface = {
  surfaceId: 'trip',
  catalogId: basicCatalogId,
  components: [{ id: 'root', component: 'Text', text: { '@path': '/city' } }],
  dataModel: { city: 'Lisbon' },
};
it('renders a detached snapshot with the Threadplane class on the server', () => {
  const html = renderToString(
    <A2uiSurface surface={surface} className="trip" />
  );
  expect(html).toContain('a2ui-surface trip');
  expect(html).toContain('Lisbon');
});
it('allows an explicit Basic override on live surfaces', () => {
  const runtime = createA2uiRuntime();
  runtime.apply({ version: '1.0', createSurface: surface });
  const view = render(
    <A2uiSurface
      runtime={runtime}
      surfaceId="trip"
      catalog={{
        ...a2uiBasicCatalog(),
        Text: ({ props }) => <strong>{String(props['text'])}</strong>,
      }}
    />
  );
  expect(view.container.querySelector('strong')?.textContent).toBe('Lisbon');
  view.unmount();
  runtime.dispose();
});
