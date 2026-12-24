import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToString } from 'react-dom/server';
import { useSyncExternalStore } from 'react';
import { createA2uiSurfaces } from '@threadplane/content/a2ui';
import { A2uiSurface } from '../surface.js';
import { A2UI_BASIC_CATALOG_ID, type A2uiMessage } from '@threadplane/a2ui';
import { it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { A2uiV1Surface } from './index.js';
import { createA2uiRuntime, basicCatalogId } from '@threadplane/a2ui/v1';
afterEach(cleanup);
const guest = { '@path': '/guest' };
const checks = [
  {
    condition: { '@call': 'required', args: { value: guest } },
    message: 'Guest required',
  },
];
const components = [
  { id: 'root', component: 'Column', children: ['name', 'save'] },
  {
    id: 'name',
    component: 'TextField',
    label: 'Guest',
    value: guest,
    '@checks': checks,
    '@accessibility': {
      label: { '@path': '/label' },
      description: 'Enter a name',
    },
  },
  {
    id: 'save',
    component: 'Button',
    child: 'label',
    '@checks': checks,
    action: { event: { name: 'saveGuest', context: { guest } } },
  },
  { id: 'label', component: 'Text', text: 'Save guest' },
];
const createSurface = { surfaceId: 's', catalogId: basicCatalogId };
const dataModel = { guest: '', label: 'Guest name' };
for (const frames of [
  [
    {
      version: '1.0',
      createSurface: { ...createSurface, dataModel, components },
    },
  ],
  [
    { version: '1.0', createSurface },
    { version: '1.0', updateComponents: { surfaceId: 's', components } },
    { version: '1.0', updateDataModel: { surfaceId: 's', value: dataModel } },
  ],
]) {
  it(
    'gates and submits the guest form in ' + frames.length + ' frames',
    async () => {
      const send = vi.fn();
      const runtime = createA2uiRuntime({ send });
      frames.forEach((frame) => runtime.apply(frame));
      const ui = render(<A2uiV1Surface runtime={runtime} surfaceId="s" />);
      const input = ui.getByRole('textbox', { name: 'Guest name' });
      const button = ui.getByRole('button', {
        name: 'Save guest',
      }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      fireEvent.change(input, { target: { value: 'Ada' } });
      expect(ui.getByRole('textbox')).toBe(input);
      expect(button.disabled).toBe(false);
      await act(async () => {
        button.click();
      });
      ui.unmount();
      expect(send.mock.calls[0][0]).toMatchObject({
        version: '1.0',
        action: { context: { guest: 'Ada' } },
      });
      runtime.dispose();
    }
  );
}

{
  const version = '1.0';
  it(
    'validates and sends an edited guest through the public store for ' +
      version,
    async () => {
      const guest = { '@path': '/guest' };
      const messages: A2uiMessage[] = [
        {
          version,
          createSurface: { surfaceId: 's', catalogId: A2UI_BASIC_CATALOG_ID },
        },
        {
          version,
          updateComponents: {
            surfaceId: 's',
            components: [
              {
                id: 'root',
                component: 'Column',
                children: ['field', 'button'],
              },
              {
                id: 'field',
                component: 'TextField',
                label: 'Guest',
                value: guest,
                '@checks': [
                  {
                    condition: { '@call': 'required', args: { value: guest } },
                    message: 'Guest required',
                  },
                ],
              },
              {
                id: 'button',
                component: 'Button',
                child: 'title',
                '@checks': [
                  {
                    condition: { '@call': 'required', args: { value: guest } },
                    message: 'Guest required',
                  },
                ],
                action: { event: { name: 'saveGuest', context: { guest } } },
              },
              { id: 'title', component: 'Text', text: 'Save guest' },
            ],
          },
        },
        { version, updateDataModel: { surfaceId: 's', value: { guest: '' } } },
      ];
      const send = vi.fn();
      const store = createA2uiSurfaces();
      messages.forEach((frame) => store.apply(frame));
      function Form() {
        const snapshot = useSyncExternalStore(
          store.subscribe,
          store.getSnapshot
        );
        return (
          <A2uiSurface
            surfaces={store}
            surface={snapshot.surfaces[0]}
            onAction={send}
          />
        );
      }
      const ui = render(<Form />);
      const button = ui.getByRole('button');
      fireEvent.click(button);
      expect(send).not.toHaveBeenCalled();
      fireEvent.change(ui.getByRole('textbox'), { target: { value: 'Ada' } });
      fireEvent.click(button);
      ui.unmount();
      store.dispose();
      expect(send.mock.calls[0][0]).toMatchObject({
        version,
        action: { context: { guest: 'Ada' } },
      });
    }
  );
}

it('keeps live and hidden attributes current on an overridden native view', () => {
  const runtime = createA2uiRuntime({ readOnly: true });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      dataModel: { hidden: true },
      components: [
        {
          id: 'root',
          component: 'Text',
          text: 'Status',
          '@accessibility': { live: 'polite', hidden: { '@path': '/hidden' } },
        },
      ],
    },
  });
  const reveal = () =>
    runtime.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 's', path: '/hidden', value: false },
    });
  const ui = render(
    <A2uiV1Surface
      runtime={runtime}
      surfaceId="s"
      catalog={{
        Text: ({ props }) => <strong>{String(props['text'])}</strong>,
      }}
    />
  );
  const target = ui.container.querySelector('[aria-live="polite"]');
  expect(target?.querySelector('strong')?.textContent).toBe('Status');
  expect(target?.getAttribute('aria-hidden')).toBe('true');
  expect(target?.hasAttribute('inert')).toBe(true);
  act(reveal);
  expect(ui.container.querySelector('[aria-live="polite"]')).toBe(target);
  expect(target?.hasAttribute('aria-hidden')).toBe(false);
  expect(target?.hasAttribute('inert')).toBe(false);
  ui.unmount();
  runtime.dispose();
});

it('renders formatted text with escaped HTML and filtered links', async () => {
  const runtime = createA2uiRuntime();
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [
        {
          id: 'root',
          component: 'Text',
          text: '## **Welcome**\n\n- *guest*\n- [unsafe](javascript:alert)\n\n<script>bad()</script>',
        },
      ],
    },
  });
  const ui = render(<A2uiV1Surface runtime={runtime} surfaceId="s" />);
  const target = ui.container;
  expect(target.querySelector('h2 strong')?.textContent).toBe('Welcome');
  expect(target.querySelector('li em')?.textContent).toBe('guest');
  expect(target.querySelector('script, a[href^="javascript:"]')).toBeNull();
  ui.unmount();
  runtime.dispose();
});
const examples = JSON.parse(
  readFileSync(
    join(__dirname, '../../../../a2ui/schemas/v1/examples.json'),
    'utf8'
  )
);
for (const name of Object.keys(examples)) {
  it('renders ' + name, () => {
    const runtime = createA2uiRuntime({ allowDataModel: true, readOnly: true });
    const frames = examples[name];
    const surfaceId = frames[0].createSurface.surfaceId;
    frames.forEach((frame: unknown) => runtime.apply(frame));
    const markup = renderToString(
      <A2uiV1Surface runtime={runtime} surfaceId={surfaceId} />
    );
    expect(markup).toContain('a2ui-');
    expect(markup).not.toContain('[object Object]');
    runtime.dispose();
  });
}
