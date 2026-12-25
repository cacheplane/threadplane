import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  A2uiSurfaceComponent,
  a2uiBasicCatalog,
  createA2uiSurfaceStore,
} from '@threadplane/angular/a2ui';
import { A2UI_BASIC_CATALOG_ID, type A2uiMessage } from '@threadplane/a2ui';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { it, expect, vi } from 'vitest';
import { A2uiV1SurfaceComponent } from './public-api';
import { createA2uiRuntime, basicCatalogId } from '@threadplane/a2ui/v1';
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

it.each([
  { readOnly: true, blocked: false },
  { readOnly: false, blocked: false },
  { readOnly: false, blocked: true },
])('opens a Basic modal locally without a sender (readOnly=$readOnly, blocked=$blocked)', async ({ readOnly, blocked }) => {
  const runtime = createA2uiRuntime({ readOnly });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [
        { id: 'root', component: 'Modal', trigger: 'open', content: 'body' },
        {
          id: 'open', component: 'Button', child: 'caption',
          action: { event: { name: 'viewed' } },
          ...(blocked ? { '@checks': [{ condition: false, message: 'Blocked' }] } : {}),
        },
        { id: 'caption', component: 'Text', text: 'Details' },
        { id: 'body', component: 'Text', text: 'Fare rules' },
      ],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const trigger = host.querySelector<HTMLButtonElement>('.a2ui-modal__trigger button')!;
  const dialog = host.querySelector('dialog')!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  expect(trigger.disabled).toBe(blocked);
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click();
  // A click on content inside a disabled button can still bubble to its wrapper.
  if (blocked) trigger.querySelector<HTMLElement>('span')!.click();
  fixture.detectChanges();
  expect(dialog.open).toBe(!blocked);
  expect(trigger.getAttribute('aria-expanded')).toBe(String(!blocked));
  if (!blocked) {
    expect(dialog.textContent).toContain('Fare rules');
    dialog.querySelector('button')!.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  }
  runtime.dispose();
});

it('links each invalid Basic control to its own alert and clears the links on recovery', async () => {
  const runtime = createA2uiRuntime();
  const fields = [
    { id: 'amount', component: 'TextField', variant: 'number', label: 'Amount' },
    { id: 'when', component: 'DateTimeInput', enableDate: true },
    { id: 'rating', component: 'Slider', max: 5 },
    { id: 'accept', component: 'CheckBox', label: 'Accept' },
    { id: 'seat', component: 'ChoicePicker', options: [{ label: 'A', value: 'a' }] },
    { id: 'notes', component: 'TextField', variant: 'longText', label: 'Notes', '@checks': checks },
  ];
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [
        { id: 'root', component: 'Column', children: fields.map(field => field.id) },
        ...fields.map(field => ({
          ...field,
          value: field.id === 'notes' ? guest : { '@path': '/' + field.id },
        })),
      ],
      dataModel: { amount: 'oops', when: '2027-02-30', rating: 6, accept: 'false', seat: ['b'], guest: '' },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const controls = host.querySelectorAll('[aria-invalid=true]');
  expect(controls).toHaveLength(fields.length);
  const alerts = Array.from(host.querySelectorAll('[role=alert]'));
  expect(alerts).toHaveLength(fields.length);
  expect(new Set(alerts.map(alert => alert.id)).size).toBe(fields.length);
  controls.forEach((control, index) => {
    expect(alerts[index].id).toBeTruthy();
    expect(control.getAttribute('aria-describedby')).toBe(alerts[index].id);
  });

  runtime.apply({
    version: '1.0',
    updateDataModel: {
      surfaceId: 's',
      path: '/',
      value: { amount: '4', when: '2027-02-28', rating: 5, accept: false, seat: ['a'], guest: 'Ada' },
    },
  });
  fixture.detectChanges();
  await fixture.whenStable();
  expect(host.querySelector('[role=alert], [aria-invalid=true], [aria-describedby]')).toBeNull();
  runtime.dispose();
});

it.each([
  ['12:30', 'time'],
  ['2027-02-28T12:30', 'datetime-local'],
])('keeps the inferred input type after clearing %s', async (when, type) => {
  const runtime = createA2uiRuntime();
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      dataModel: { when },
      components: [
        {
          id: 'root',
          component: 'DateTimeInput',
          enableTime: true,
          value: { '@path': '/when' },
        },
      ],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const field = host.querySelector('input')!;
  expect(field.type).toBe(type);
  field.value = '';
  field.dispatchEvent(new Event('input'));
  field.dispatchEvent(new Event('change'));
  await fixture.whenStable();
  expect(runtime.model('s')).toEqual({ when: '' });
  expect(host.querySelector('input')?.type).toBe(type);
  runtime.dispose();
});

it('drops rejected audio sources and restores the named player on recovery', async () => {
  const runtime = createA2uiRuntime();
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [{
        id: 'root', component: 'AudioPlayer',
        url: { '@path': '/clip' }, description: 'Voice note',
      }],
      dataModel: { clip: '/first.mp3' },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  const host: HTMLElement = fixture.nativeElement;
  const refresh = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await refresh();
  const audio = () => host.querySelector('audio');
  const update = async (value: string) => {
    runtime.apply({
      version: '1.0',
      updateDataModel: { surfaceId: 's', path: '/clip', value },
    });
    await refresh();
  };
  expect(audio()?.getAttribute('src')).toBe('/first.mp3');
  for (const value of ['//invalid.example/bad.mp3', '', '   ']) {
    await update(value);
    expect(audio()).toBeNull();
  }
  await update('/recovered.mp3');
  expect(audio()?.getAttribute('src')).toBe('/recovered.mp3');
  expect(audio()?.getAttribute('aria-label')).toBe('Voice note');
  expect(audio()?.controls).toBe(true);
  runtime.dispose();
});

it('blocks an invalid seat until a visible edit corrects the model', async () => {
  const send = vi.fn();
  const value = { '@path': '/answer' };
  const fields = [
    { id: 'root', component: 'Column', children: ['field', 'save'] },
    {
      id: 'field',
      component: 'ChoicePicker',
      label: 'Seat',
      value,
      options: [
        { label: 'Aisle', value: 'a' },
        { label: 'Window', value: 'b' },
      ],
    },
    {
      id: 'save',
      component: 'Button',
      child: 'caption',
      action: { event: { name: 'save', context: { answer: value } } },
    },
    { id: 'caption', component: 'Text', text: 'Save' },
  ];
  const runtime = createA2uiRuntime({ send });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: fields,
      dataModel: { answer: ['a', 'b'] },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const input = host.querySelector('input');
  const save = host.querySelector('button');
  if (!input || !save) throw Error('Missing controls');
  expect(save.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')?.textContent).toContain(
    'available option'
  );
  expect(host.querySelector(':checked')).toBeNull();
  input.click();
  fixture.detectChanges();
  await fixture.whenStable();
  expect(save.disabled).toBe(false);
  expect(host.querySelector('[role=alert]')).toBeNull();
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({ answer: ['a'] });
  runtime.dispose();
});

it.each(['checkbox', 'chips'])(
  'disables read-only %s choices, including filtered results',
  async (displayStyle) => {
    const runtime = createA2uiRuntime({ readOnly: true });
    runtime.apply({
      version: '1.0',
      createSurface: {
        ...createSurface,
        dataModel: { pick: ['a'] },
        components: [
          {
            id: 'root',
            component: 'ChoicePicker',
            label: 'Choose',
            filterable: true,
            displayStyle,
            value: { '@path': '/pick' },
            options: [
              { label: 'First', value: 'a' },
              { label: 'Second', value: 'b' },
            ],
          },
        ],
      },
    });
    const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
    fixture.componentRef.setInput('runtime', runtime);
    fixture.componentRef.setInput('surfaceId', 's');
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const controls = () =>
      el.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        'button,input[type=radio],input[type=checkbox]'
      );
    expect(controls()).toHaveLength(2);
    expect(controls()[1].disabled).toBe(true);
    const filter = el.querySelector<HTMLInputElement>('input[type=text]');
    if (!filter) throw Error('Missing choice filter');
    filter.value = 'Second';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(controls()).toHaveLength(1);
    expect(controls()[0].disabled).toBe(true);
    controls()[0].click();
    expect(runtime.model('s')).toEqual({ pick: ['a'] });
    runtime.dispose();
  }
);
it.each([
  { label: 'Amount', variant: 'number', initial: '12.5 USD', shown: '', error: 'valid number', edit: '-12.5' },
  { label: 'Guest', variant: 'shortText', initial: 'Ada\nLovelace', shown: 'AdaLovelace', error: 'single line', edit: 'Ada Lovelace' },
])('blocks invalid $variant values until a visible edit corrects the model', async ({ label, variant, initial, shown, error, edit }) => {
  const send = vi.fn();
  const value = { '@path': '/answer' };
  const fields = [
    { id: 'root', component: 'Column', children: ['field', 'save'] },
    {
      id: 'field',
      component: 'TextField',
      label,
      value,
      variant,
    },
    {
      id: 'save',
      component: 'Button',
      child: 'caption',
      action: { event: { name: 'save', context: { answer: value } } },
    },
    { id: 'caption', component: 'Text', text: 'Save' },
  ];
  const runtime = createA2uiRuntime({ send });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: fields,
      dataModel: { answer: initial },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const input = host.querySelector('input');
  const save = host.querySelector('button');
  if (!input || !save) throw Error('Missing controls');
  expect(save.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')?.textContent).toContain(error);
  expect(input.value).toBe(shown);
  input.value = edit;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(save.disabled).toBe(false);
  expect(host.querySelector('[role=alert]')).toBeNull();
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({ answer: edit });
  runtime.dispose();
});

it('keeps the first tab selected when a removed selection returns', async () => {
  const runtime = createA2uiRuntime();
  const tabs = (ids: string[]) => ({
    id: 'root', component: 'Tabs',
    tabs: ids.map((child) => ({ title: child, child })),
  });
  const ids = ['a', 'b', 'c'];
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [tabs(ids), ...ids.map((id) => ({ id, component: 'Text', text: id }))],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  const host: HTMLElement = fixture.nativeElement;
  const refresh = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await refresh();
  const update = async (remaining: string[]) => {
    runtime.apply({
      version: '1.0',
      updateComponents: { surfaceId: 's', components: [tabs(remaining)] },
    });
    await refresh();
  };
  const selected = () => host.querySelector('[role=tab][aria-selected=true]')?.textContent;
  host.querySelectorAll('button')[2].click();
  await refresh();
  expect(selected()).toBe('c');
  await update(['a']);
  expect(selected()).toBe('a');
  await update(ids);
  expect(selected()).toBe('a');
  expect(host.querySelector('[role=tabpanel]')?.textContent).toBe('a');
  runtime.dispose();
});

it('renders each templated list item with its own label and sends its own action', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      dataModel: { items: [{ name: 'A' }, { name: 'B' }] },
      components: [
        {
          id: 'root',
          component: 'List',
          children: { componentId: 'row', path: '/items' },
        },
        {
          id: 'row',
          component: 'Button',
          child: 'label',
          action: {
            event: { name: 'pick', context: { name: { '@path': 'name' } } },
          },
        },
        { id: 'label', component: 'Text', text: { '@path': 'name' } },
      ],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const buttons = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll('button')
  );
  expect(buttons.map((button) => button.textContent?.trim())).toEqual([
    'A',
    'B',
  ]);
  buttons[1].click();
  await fixture.whenStable();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({
    version: '1.0',
    action: { name: 'pick', sourceComponentId: 'row', context: { name: 'B' } },
  });
  runtime.dispose();
});
it('blocks an invalid day until a visible edit corrects the model', async () => {
  const send = vi.fn();
  const value = { '@path': '/answer' };
  const fields = [
    { id: 'root', component: 'Column', children: ['field', 'save'] },
    {
      id: 'field',
      component: 'DateTimeInput',
      label: 'Day',
      value,
      enableDate: true,
    },
    {
      id: 'save',
      component: 'Button',
      child: 'caption',
      action: { event: { name: 'save', context: { answer: value } } },
    },
    { id: 'caption', component: 'Text', text: 'Save' },
  ];
  const runtime = createA2uiRuntime({ send });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: fields,
      dataModel: { answer: '2027-02-30' },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const input = host.querySelector('input');
  const save = host.querySelector('button');
  if (!input || !save) throw Error('Missing controls');
  expect(save.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')?.textContent).toContain(
    'valid date'
  );
  expect(input.value).toBe('');
  input.value = '2027-02-28';
  input.dispatchEvent(new Event('change', { bubbles: true }));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(save.disabled).toBe(false);
  expect(host.querySelector('[role=alert]')).toBeNull();
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({
    answer: '2027-02-28',
  });
  runtime.dispose();
});

it('blocks out-of-range date edits without button checks and recovers on correction', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const day = { '@path': '/day' };
  const fields = [
    { id: 'root', component: 'Column', children: ['day', 'save'] },
    { id: 'day', component: 'DateTimeInput', enableDate: true, label: 'Day',
      value: day, min: '2027-01-02', max: '2027-01-10' },
    { id: 'save', component: 'Button', child: 'caption',
      action: { event: { name: 'save', context: { day } } } },
    { id: 'caption', component: 'Text', text: 'Save' },
  ];
  runtime.apply({
    version: '1.0',
    createSurface: { ...createSurface, components: fields, dataModel: { day: '2027-01-05' } },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  const host: HTMLElement = fixture.nativeElement;
  const refresh = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await refresh();
  const date = host.querySelector('input');
  const save = host.querySelector('button');
  if (!date || !save) throw Error('Date form missing');
  const edit = async (value: string) => {
    date.value = value;
    date.dispatchEvent(new Event('change', { bubbles: true }));
    await refresh();
  };
  await edit('2027-01-20');
  expect(save.disabled).toBe(true);
  expect(date.getAttribute('aria-invalid')).toBe('true');
  expect(host.querySelector('[role=alert]')?.textContent).toContain('2027-01-10');
  save.click();
  expect(send).not.toHaveBeenCalled();
  await edit('2027-01-10');
  expect(save.disabled).toBe(false);
  expect(host.querySelector('[role=alert]')).toBeNull();
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({ day: '2027-01-10' });
  runtime.dispose();
});

it('binds a pending child only when its view mounts and retains its parent', async () => {
  const runtime = createA2uiRuntime({ send: vi.fn() });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: [{ id: 'root', component: 'Card', child: 'later' }],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const parent = el.querySelector('[data-a2ui-id="root"]');
  expect(parent).toBeTruthy();
  expect(el.querySelector('[data-a2ui-id="later"]')).toBeNull();
  expect(parent?.querySelector('render-element')).toBeNull();
  runtime.apply({
    version: '1.0',
    updateComponents: {
      surfaceId: 's',
      components: [{ id: 'later', component: 'Text', text: 'Now here' }],
    },
  });
  fixture.detectChanges();
  await fixture.whenStable();
  expect(el.querySelector('[data-a2ui-id="root"]')).toBe(parent);
  expect(
    parent?.querySelector('[data-a2ui-id="later"]')?.textContent
  ).toContain('Now here');
  runtime.dispose();
});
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
      const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
      fixture.componentRef.setInput('runtime', runtime);
      fixture.componentRef.setInput('surfaceId', 's');
      fixture.detectChanges();
      await fixture.whenStable();
      const el: HTMLElement = fixture.nativeElement;
      const input = el.querySelector('input');
      const button = el.querySelector('button');
      if (!button || !input) throw Error('Guest controls missing');
      expect(input.getAttribute('aria-label')).toBe('Guest name');
      expect(button.disabled).toBe(true);
      input.value = 'Ada';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(el.querySelector('input')).toBe(input);
      expect(button.disabled).toBe(false);
      button.click();
      await fixture.whenStable();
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
      const store = createA2uiSurfaceStore();
      messages.forEach((frame) => store.apply(frame));
      const fixture = TestBed.createComponent(A2uiSurfaceComponent);
      fixture.componentRef.setInput('state', store.surfaceState('s')());
      fixture.componentRef.setInput('catalog', a2uiBasicCatalog());
      fixture.componentInstance.action.subscribe(send);
      fixture.detectChanges();
      await fixture.whenStable();
      const el: HTMLElement = fixture.nativeElement;
      const button = el.querySelector('button');
      const input = el.querySelector('input');
      if (!button || !input) throw Error('Guest controls missing');
      button.click();
      expect(send).not.toHaveBeenCalled();
      input.value = 'Ada';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      button.click();
      await fixture.whenStable();
      expect(send.mock.calls[0][0]).toMatchObject({
        version,
        action: { context: { guest: 'Ada' } },
      });
    }
  );
}

@Component({ standalone: true, template: '<strong>{{ text() }}</strong>' })
class CustomText {
  readonly text = input.required<string>();
}
it('keeps live and hidden attributes current on an overridden native view', async () => {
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
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('catalog', {
    ...a2uiBasicCatalog(),
    Text: CustomText,
  });
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const target = host.querySelector('[aria-live="polite"]');
  expect(target?.querySelector('strong')?.textContent).toBe('Status');
  expect(target?.getAttribute('aria-hidden')).toBe('true');
  expect(target?.hasAttribute('inert')).toBe(true);
  reveal();
  fixture.detectChanges();
  await fixture.whenStable();
  expect(host.querySelector('[aria-live="polite"]')).toBe(target);
  expect(target?.hasAttribute('aria-hidden')).toBe(false);
  expect(target?.hasAttribute('inert')).toBe(false);
  runtime.dispose();
});

it('blocks a non-boolean checkbox value until a visible edit corrects the model', async () => {
  const send = vi.fn();
  const value = { '@path': '/answer' };
  const fields = [
    { id: 'root', component: 'Column', children: ['field', 'save'] },
    { id: 'field', component: 'CheckBox', label: 'Consent', value },
    {
      id: 'save',
      component: 'Button',
      child: 'caption',
      action: { event: { name: 'save', context: { answer: value } } },
    },
    { id: 'caption', component: 'Text', text: 'Save' },
  ];
  const runtime = createA2uiRuntime({ send });
  runtime.apply({
    version: '1.0',
    createSurface: {
      ...createSurface,
      components: fields,
      dataModel: { answer: 'false' },
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const input = host.querySelector('input');
  const save = host.querySelector('button');
  if (!input || !save) throw Error('Missing controls');
  expect(save.disabled).toBe(true);
  expect(host.querySelector('[role=alert]')?.textContent).toContain('checkbox');
  expect(host.querySelector(':checked')).toBeNull();
  input.click();
  fixture.detectChanges();
  await fixture.whenStable();
  expect(save.disabled).toBe(false);
  expect(host.querySelector('[role=alert]')).toBeNull();
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({ answer: true });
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
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.componentRef.setInput('runtime', runtime);
  fixture.detectChanges();
  await fixture.whenStable();
  const target: HTMLElement = fixture.nativeElement;
  expect(target.querySelector('h2 strong')?.textContent).toBe('Welcome');
  expect(target.querySelector('li em')?.textContent).toBe('guest');
  expect(target.querySelector('script, a[href^="javascript:"]')).toBeNull();
  runtime.dispose();
});
const examples = JSON.parse(
  readFileSync(
    join(__dirname, '../../../a2ui/schemas/v1/examples.json'),
    'utf8'
  )
);
for (const name of Object.keys(examples)) {
  it('renders ' + name, () => {
    const runtime = createA2uiRuntime({ allowDataModel: true, readOnly: true });
    const frames = examples[name];
    const surfaceId = frames[0].createSurface.surfaceId;
    frames.forEach((frame: unknown) => runtime.apply(frame));
    const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
    fixture.componentRef.setInput('runtime', runtime);
    fixture.componentRef.setInput('surfaceId', surfaceId);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('a2ui-v1-node > *')
    ).toBeTruthy();
    fixture.destroy();
    runtime.dispose();
  });
}

it('shows the snapped value and waits for a slider correction before submitting', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const price = { '@path': '/price' };
  runtime.apply({ version: '1.0', createSurface: {
    surfaceId: 's', catalogId: basicCatalogId, dataModel: { price: 3.2 },
    components: [
      { id: 'root', component: 'Column', children: ['price', 'save'] },
      { id: 'price', component: 'Slider', label: 'Price', min: 0, max: 10, steps: 4, value: price },
      { id: 'save', component: 'Button', child: 'title', action: { event: { name: 'save', context: { price } } } },
      { id: 'title', component: 'Text', text: 'Save' },
    ]
  } });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 's');
  fixture.detectChanges();
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  const slider = host.querySelector('input')!;
  const save = host.querySelector('button')!;
  expect([slider.value, slider.step]).toEqual(['2.5', '2.5']);
  expect(host.querySelector('label')?.textContent).toContain('Price: 2.5');
  expect(host.querySelector('[role=alert]')).not.toBeNull();
  expect(save.disabled).toBe(true);
  slider.value = '5';
  slider.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
  expect(host.querySelector('[role=alert]')).toBeNull();
  expect(save.disabled).toBe(false);
  save.click();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][0].action.context).toEqual({ price: 5 });
  runtime.dispose();
});
