import { basicCatalogId } from '@threadplane/a2ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  ɵa2uiMessageReports,
  ɵremoveA2uiMessageReport,
} from '@threadplane/angular/chat/shared';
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

// The component reports in development; the specs read the lines off these spies.
let error: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  for (const { key } of ɵa2uiMessageReports()) ɵremoveA2uiMessageReport(key);
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  error.mockRestore();
  warn.mockRestore();
});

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

const lines = (...components: object[]) =>
  [
    { createSurface: { catalogId: basicCatalogId, surfaceId: 's' } },
    { updateComponents: { surfaceId: 's', components } },
  ]
    .map((frame) => JSON.stringify({ version: '1.0', ...frame }) + '\n')
    .join('');
const column = (...children: string[]) => ({
  id: 'root',
  component: 'Column',
  children,
});
const BAD = lines(column('t'), {
  id: 't',
  component: 'Text',
  text: 'x',
  foo: 1,
});
const BAD_LINE = `[threadplane] A2UI message not drawn: line 2, /updateComponents/components/1/foo ("t"): Validation failed for component 'Text' (t): root: Unrecognized key(s) in object: 'foo'`;

describe('A2uiMessageSurfacesComponent development findings', () => {
  function create(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(A2uiMessageSurfacesComponent);
    const set = (next: Record<string, unknown>) => {
      for (const [name, value] of Object.entries(next))
        fixture.componentRef.setInput(name, value);
      fixture.detectChanges();
    };
    set(inputs);
    return { fixture, set };
  }

  it('prints why a message was not drawn, once, and records it', () => {
    const fixture = render(BAD);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(warn).not.toHaveBeenCalled();
    const [report] = ɵa2uiMessageReports();
    expect(report).toMatchObject({
      label: 'Message 1',
      status: 'checked',
      omitted: 0,
    });
    expect(report.findings).toMatchObject([
      { severity: 'error', code: 'VALIDATION_FAILED', line: 2 },
    ]);
    expect(
      report.findings[0].source?.startsWith(
        '{"version":"1.0","updateComponents"'
      )
    ).toBe(true);
  });

  it('does not repeat the same source, and writes its report again', () => {
    const { set } = create({ source: BAD });
    set({ streaming: true });
    set({ streaming: false });
    expect(error).toHaveBeenCalledTimes(1);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('counts lines after the marker when the text still has it', () => {
    create({ source: '\n---a2ui_JSON---\n' + BAD });
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(ɵa2uiMessageReports()[0].findings[0].source).toBe(
      BAD.split('\n')[1]
    );
  });

  it('warns about a child that no message defines', () => {
    render(lines(column('missing')));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[threadplane] A2UI surface "s": "root" refers to "missing", which no message defines.'
    );
    expect(error).not.toHaveBeenCalled();
  });

  it('names the surface that is not drawn, and a message that leaves none', () => {
    render(lines({ id: 't', component: 'Text', text: 'x' }));
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI surface "s" not drawn: Surface "s" has no component with the id "root", so nothing is drawn.'
    );
    render('');
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI message not drawn: The message leaves no surface, so nothing is drawn.'
    );
  });

  it('prints nothing while streaming, then records a clean message', () => {
    const { set } = create({
      streaming: true,
      source: surface('s', 'Hello'),
    });
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'streaming', findings: [], omitted: 0 },
    ]);
    set({ streaming: false });
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'checked', findings: [] },
    ]);
  });

  it('prints a rejection at once while still streaming', () => {
    create({ streaming: true, source: BAD });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(ɵa2uiMessageReports()[0].status).toBe('checked');
  });

  it('inspects again when the source changes', () => {
    const { set } = create({ source: surface('s', 'Hello') });
    set({ source: BAD });
    expect(error).toHaveBeenCalledTimes(1);
    expect(ɵa2uiMessageReports()).toHaveLength(1);
    expect(ɵa2uiMessageReports()[0].findings).toHaveLength(1);
  });

  it('labels the report with the message position', () => {
    create({ messageIndex: 2, source: surface('s', 'Hello') });
    expect(ɵa2uiMessageReports()[0].label).toBe('Message 3');
  });

  it('relabels its report when the message moves, without printing again', () => {
    const { set } = create({ source: BAD });
    set({ messageIndex: 4 });
    expect(error).toHaveBeenCalledTimes(1);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { label: 'Message 5', findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('removes its report when destroyed', () => {
    const { fixture } = create({ source: BAD });
    create({ source: surface('s', 'Hello') });
    expect(ɵa2uiMessageReports()).toHaveLength(2);
    fixture.destroy();
    expect(ɵa2uiMessageReports()).toMatchObject([{ findings: [] }]);
  });

  it('cuts a long offending line to 500 characters', () => {
    const source = lines(column('t'), {
      id: 't',
      component: 'Text',
      text: 'x'.repeat(600),
      foo: 1,
    });
    create({ source });
    expect(ɵa2uiMessageReports()[0].findings[0].source).toBe(
      source.split('\n')[1].slice(0, 500)
    );
  });

  it.each([
    [60, '10 more findings not shown.'],
    [51, '1 more finding not shown.'],
  ])(
    'prints and records the first 50 of %i findings, then counts the rest',
    (count, closing) => {
      const spare = Array.from({ length: count }, (_, index) => ({
        id: `spare${index}`,
        component: 'Text',
        text: 'x',
      }));
      create({
        source: lines({ id: 'root', component: 'Text', text: 'x' }, ...spare),
      });
      const [report] = ɵa2uiMessageReports();
      expect(report.findings).toHaveLength(50);
      expect(report.omitted).toBe(count - 50);
      expect(warn).toHaveBeenCalledTimes(51);
      expect(warn).toHaveBeenLastCalledWith(
        `[threadplane] A2UI message: ${closing}`
      );
    }
  );

  it('prints a rejection once while its message keeps streaming', () => {
    let source = BAD;
    const { set } = create({ streaming: true, source });
    for (let chunk = 0; chunk < 5; chunk++)
      set({ source: (source += '{"version":') });
    set({ streaming: false });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('inspects again when an unfinished rejected line completes', () => {
    const source = surface('s', 'Hello');
    const { fixture, set } = create({ source: source.slice(0, -20) });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI message not drawn: line 2, /: The line is not valid JSON.'
    );
    set({ source });
    expect(fixture.nativeElement.textContent).toContain('Hello');
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'checked', findings: [] },
    ]);
  });

  it('prints what is wrong with the line once it completes', () => {
    const { set } = create({ source: BAD.slice(0, -20) });
    set({ source: BAD });
    expect(error).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenLastCalledWith(BAD_LINE);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('inspects a source that does not extend the rejected one', () => {
    const { set } = create({ streaming: true, source: BAD });
    set({ source: '{not json}\n' });
    expect(error).toHaveBeenCalledTimes(2);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'INVALID_FRAME' }] },
    ]);
  });

  it('inspects a clean message again when its source grows', () => {
    const source = surface('s', 'Hello');
    const { set } = create({ source });
    set({ source: source + '{not json}\n' });
    expect(error).toHaveBeenCalledTimes(1);
    expect(ɵa2uiMessageReports()).toMatchObject([
      { findings: [{ code: 'INVALID_FRAME' }] },
    ]);
  });

  it('does not inspect a source that is too large, says so once and drops its entry', () => {
    const source = surface('s', 'x'.repeat(200_000));
    const { set } = create({ streaming: true, source });
    expect(ɵa2uiMessageReports()).toMatchObject([{ status: 'streaming' }]);
    set({ streaming: false });
    expect(ɵa2uiMessageReports()).toEqual([]);
    set({ streaming: true });
    set({ streaming: false });
    expect(ɵa2uiMessageReports()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `[threadplane] A2UI message is too large to inspect in development (${source.length} characters).`
    );
  });

  it('drops its entry when the inspection itself throws', () => {
    // The reader builds one runtime with these catalogs; the inspection builds the next.
    const catalogs: never[] = [];
    let builds = 0;
    Object.defineProperty(catalogs, 'map', {
      value: () => {
        if (builds++) throw Error('No second runtime');
        return [];
      },
    });
    const { fixture, set } = create({
      options: { runtime: { catalogs } },
      streaming: true,
      source: surface('s', 'Hello'),
    });
    expect(ɵa2uiMessageReports()).toHaveLength(1);
    set({ streaming: false });
    expect(ɵa2uiMessageReports()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[threadplane] A2UI message could not be inspected: No second runtime'
    );
    expect(fixture.nativeElement.textContent).toContain('Hello');
  });
});

describe('A2uiMessageSurfacesComponent with ngDevMode false', () => {
  type Global = typeof globalThis & { ngDevMode?: unknown };
  // Angular's test environment defines the global itself and reads it while
  // resetting TestBed, so restore it rather than deleting it.
  const original = (globalThis as Global).ngDevMode;
  afterEach(() => {
    (globalThis as Global).ngDevMode = original;
  });

  it('renders the message, and prints and records nothing', () => {
    (globalThis as Global).ngDevMode = false;
    const fixture = render(surface('s', 'Hello') + '{"version":"1.0"}\n');
    render(surface('s', 'Drawn'));
    expect(fixture.nativeElement.textContent).toContain('unavailable');
    expect(document.body.textContent).toContain('Drawn');
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(ɵa2uiMessageReports()).toEqual([]);
  });
});
