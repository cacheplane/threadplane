import { basicCatalogId } from '@threadplane/a2ui';
import { describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ErrorHandler, inject, Injector } from '@angular/core';
import {
  A2uiMessageSurfacesComponent,
  a2uiRenderer,
} from './message-surfaces.component';
import { a2uiBasicCatalog } from './catalog/index';

const surface = (id: string, text: unknown) =>
  JSON.stringify({
    version: '1.0',
    createSurface: { catalogId: basicCatalogId, surfaceId: id },
  }) +
  '\n' +
  JSON.stringify({
    version: '1.0',
    updateComponents: {
      surfaceId: id,
      components: [{ id: 'root', component: 'Text', text }],
    },
  }) +
  '\n';

function render(source: string) {
  const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
  fixture.componentRef.setInput('source', source);
  fixture.detectChanges();
  return fixture;
}

it('never executes transcript RPC on mount, options refresh or history remount', () => {
  const run = vi.fn(() => 6);
  const send = vi.fn();
  const runtime = {
    send,
    rendererFunctions: [
      {
        catalogId: 'example.tools',
        name: 'double',
        allowedCallers: 'agentOnly' as const,
        acceptArgs: () => true,
        acceptResult: () => true,
        run,
      },
    ],
  };
  const request = {
    version: '1.0',
    callRendererFunction: {
      functionCallId: 'once',
      callFunction: {
        catalogId: 'example.tools',
        '@call': 'double',
        args: { n: 3 },
      },
    },
  };
  for (const streaming of [true, false]) {
    const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
    fixture.componentRef.setInput('options', { runtime });
    fixture.componentRef.setInput('streaming', streaming);
    fixture.componentRef.setInput(
      'source',
      surface('s', 'Hello') + JSON.stringify(request) + '\n'
    );
    fixture.detectChanges();
    fixture.componentRef.setInput('options', { runtime: { ...runtime } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Hello');
    fixture.destroy();
  }
  expect(run).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

describe('A2uiMessageSurfacesComponent', () => {
  it('parses the message source and renders one surface per surface id', () => {
    const fixture = render(surface('s1', 'Hello') + surface('s2', 'World'));
    const surfaces = fixture.nativeElement.querySelectorAll('a2ui-v1-surface');
    expect(surfaces.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Hello');
    expect(fixture.nativeElement.textContent).toContain('World');
  });

  it('parses only what a streaming source adds, and starts over on a replacement', () => {
    const fixture = render(surface('s1', 'First').slice(0, 40));
    expect(
      fixture.nativeElement.querySelectorAll('a2ui-v1-surface').length
    ).toBe(0);
    fixture.componentRef.setInput('source', surface('s1', 'First'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('First');
    fixture.componentRef.setInput('source', surface('s9', 'Replaced'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('First');
    expect(fixture.nativeElement.textContent).toContain('Replaced');
  });

  it('renders a finished message whose last line has no trailing newline', () => {
    const fixture = render(surface('s1', 'Hello').trimEnd());
    expect(
      fixture.nativeElement.querySelectorAll('a2ui-v1-surface').length
    ).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Hello');
  });

  it('applies a last data model line that has no trailing newline', () => {
    const fixture = render(
      surface('s1', { '@path': '/title' }) +
        JSON.stringify({
          version: '1.0',
          updateDataModel: { surfaceId: 's1', value: { title: 'From data' } },
        })
    );
    expect(fixture.nativeElement.textContent).toContain('From data');
  });

  it('holds an unterminated last line back until the message stops streaming', () => {
    const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
    fixture.componentRef.setInput('source', surface('s1', 'Hello').trimEnd());
    fixture.componentRef.setInput('streaming', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Hello');
    fixture.componentRef.setInput('streaming', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Hello');
  });

  it('disables a malformed message', () => {
    const fixture = render(surface('s1', 'Kept'));
    fixture.componentRef.setInput(
      'source',
      surface('s1', 'Kept') + '{not json}\n'
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('unavailable');
    expect(fixture.nativeElement.querySelector('a2ui-v1-surface')).toBeNull();
  });

  it('submits one typed action from a completed final line', async () => {
    const submit = vi.fn();
    const fixture = render(
      JSON.stringify({
        version: '1.0',
        createSurface: {
          surfaceId: 's',
          catalogId: basicCatalogId,
          components: [
            {
              id: 'root',
              component: 'Button',
              child: 'title',
              action: { event: { name: 'book' } },
            },
            { id: 'title', component: 'Text', text: 'Book' },
          ],
        },
      })
    );
    fixture.componentRef.setInput('submitAction', submit);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0]).toMatchObject({
      version: '1.0',
      action: { name: 'book' },
    });
  });

  it('holds custom async transports until they settle and allows a later action', async () => {
    const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
    let finish!: () => void;
    const send = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    fixture.componentRef.setInput('options', { runtime: { send } });
    fixture.componentRef.setInput(
      'source',
      JSON.stringify({
        version: '1.0',
        createSurface: {
          surfaceId: 's',
          catalogId: basicCatalogId,
          components: [
            {
              id: 'root',
              component: 'Button',
              child: 'label',
              action: { event: { name: 'save' } },
            },
            { id: 'label', component: 'Text', text: 'Save' },
          ],
        },
      })
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector('button');
    button.click();
    button.click();
    fixture.detectChanges();
    expect(send).toHaveBeenCalledTimes(1);
    expect(button.closest('[inert]')).not.toBeNull();
    finish();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(button.closest('[inert]')).toBeNull();
    });
    button.click();
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('native action routing', () => {
  function booking(options: object) {
    const submit = vi.fn();
    const emit = vi.fn();
    const save = vi.fn(async () => {
      expect(inject(Injector)).toBeDefined();
      return 'Saved';
    });
    const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
    fixture.componentRef.setInput(
      'source',
      JSON.stringify({
        version: '1.0',
        createSurface: {
          surfaceId: 'trip',
          catalogId: basicCatalogId,
          dataModel: { guest: 'Ada' },
          components: [
            {
              id: 'root',
              component: 'Button',
              child: 'label',
              action: {
                event: {
                  name: 'save',
                  context: { guest: { '@path': '/guest' } },
                },
              },
            },
            { id: 'label', component: 'Text', text: 'Save' },
          ],
        },
      })
    );
    fixture.componentRef.setInput('messageIndex', 4);
    fixture.componentRef.setInput('options', options);
    fixture.componentRef.setInput('handlers', { save });
    fixture.componentRef.setInput('emitEvent', emit);
    fixture.componentRef.setInput('submitAction', submit);
    fixture.detectChanges();
    const click = () => fixture.nativeElement.querySelector('button').click();
    return { fixture, click, save, submit, emit };
  }

  it('only invokes explicitly local events and reports resolved results with their source', async () => {
    const { click, save, submit, emit } = booking({ localEvents: ['save'] });
    click();
    await vi.waitFor(() =>
      expect(emit).toHaveBeenCalledWith(
        {
          type: 'handler',
          action: 'save',
          params: { guest: 'Ada' },
          result: 'Saved',
        },
        4,
        'trip'
      )
    );
    expect(save).toHaveBeenCalledExactlyOnceWith({ guest: 'Ada' });
    expect(submit).not.toHaveBeenCalled();
  });

  it('suppresses repeat clicks until the local handler settles', async () => {
    const { fixture, click, save, submit, emit } = booking({
      localEvents: ['save'],
    });
    let finish!: (result: string) => void;
    save.mockImplementationOnce(
      () => new Promise<string>((resolve) => { finish = resolve; })
    );
    const surface = fixture.nativeElement.querySelector('a2ui-v1-surface');
    click();
    click();
    fixture.detectChanges();
    expect(save).toHaveBeenCalledTimes(1);
    expect(surface.hasAttribute('inert')).toBe(true);
    expect(surface.getAttribute('aria-busy')).toBe('true');
    expect(emit).not.toHaveBeenCalled();
    finish('Saved');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(surface.hasAttribute('inert')).toBe(false);
      expect(surface.hasAttribute('aria-busy')).toBe(false);
      expect(emit).toHaveBeenCalledTimes(1);
    });
    click();
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenCalledTimes(2);
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps unrelated handlers isolated and gives a custom transport sole delivery', () => {
    const normal = booking({});
    normal.click();
    expect(normal.submit).toHaveBeenCalledTimes(1);
    expect(normal.save).not.toHaveBeenCalled();
    const send = vi.fn();
    const custom = booking({ localEvents: ['save'], runtime: { send } });
    custom.click();
    expect(send).toHaveBeenCalledTimes(1);
    expect(custom.save).not.toHaveBeenCalled();
    expect(custom.submit).not.toHaveBeenCalled();
  });

  it('reports a failed local handler without submitting the context to the agent', async () => {
    const handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError } }],
    });
    const { click, emit, save, submit } = booking({ localEvents: ['save'] });
    const error = Error('Preview failed');
    save.mockRejectedValueOnce(error);
    click();
    await vi.waitFor(() => expect(handleError).toHaveBeenCalledWith(error));
    expect(emit).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    click();
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(1));
  });

  it('ignores a result after the message is destroyed', async () => {
    const { fixture, click, emit, save } = booking({ localEvents: ['save'] });
    click();
    expect(save).toHaveBeenCalledTimes(1);
    fixture.destroy();
    await Promise.resolve();
    expect(emit).not.toHaveBeenCalled();
  });

  it('does not report an asynchronous result on a replacement surface', async () => {
    const { fixture, click, emit, save } = booking({ localEvents: ['save'] });
    let finish!: (result: string) => void;
    const gate = new Promise<string>((resolve) => {
      finish = resolve;
    });
    save.mockReturnValueOnce(gate);
    click();
    expect(save).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('source', surface('trip', 'Replacement'));
    fixture.detectChanges();
    finish('ready');
    await gate;
    expect(emit).not.toHaveBeenCalled();
  });

  it('never submits local actions when a handler is missing or inherited', () => {
    const { click, save, submit, fixture } = booking({ localEvents: ['save'] });
    fixture.componentRef.setInput('handlers', Object.create({ save }));
    fixture.detectChanges();
    click();
    expect(save).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('a2uiRenderer', () => {
  it('builds the chat renderer around the surfaces component and its options', () => {
    const catalog = a2uiBasicCatalog();
    expect(a2uiRenderer()).toEqual({
      component: A2uiMessageSurfacesComponent,
      options: undefined,
    });
    expect(a2uiRenderer({ catalog })).toEqual({
      component: A2uiMessageSurfacesComponent,
      options: { catalog },
    });
  });
});
