import { describe, expect, it, vi } from 'vitest';
import {
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { a2uiBasicCatalog } from '@threadplane/angular/a2ui';
import { basicCatalogId } from '@threadplane/a2ui';
import { a2uiRenderer } from './public-api';

const surface = (id: string, text: string) =>
  JSON.stringify({
    version: '1.0',
    createSurface: {
      catalogId: basicCatalogId,
      surfaceId: id,
      components: [{ id: 'root', component: 'Text', text }],
    },
  }) + '\n';

describe('a2uiRenderer', () => {
  function mount() {
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    const options = { catalog: a2uiBasicCatalog() };
    const renderer = a2uiRenderer(options);
    expect(renderer.options).toBe(options);
    const fixture = TestBed.createComponent(renderer.component);
    for (const [key, value] of Object.entries({
      source: surface('old', 'Old message'),
      streaming: true,
      options,
      handlers: {},
      messageIndex: 0,
      submitAction: vi.fn(),
      emitEvent: vi.fn(),
    }))
      fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture;
  }

  it('renders the latest source and final delivery state when the renderer arrives', async () => {
    const fixture = mount();
    expect(
      fixture.nativeElement.querySelector('a2ui-message-surfaces')
    ).toBeNull();
    const [block] = await fixture.getDeferBlocks();
    expect(block).toBeDefined();
    await block.render(DeferBlockState.Loading);
    fixture.componentRef.setInput(
      'source',
      surface('new', 'Latest message').trimEnd()
    );
    fixture.componentRef.setInput('streaming', false);
    fixture.detectChanges();
    await block.render(DeferBlockState.Complete);
    expect(fixture.nativeElement.textContent).toContain('Latest message');
    expect(fixture.nativeElement.textContent).not.toContain('Old message');
  });

  it('shows a status instead of the raw frame if the chunk fails', async () => {
    const fixture = mount();
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Error);
    expect(
      fixture.nativeElement.querySelector('[role="status"]').textContent
    ).toContain('This interactive message is unavailable.');
    expect(fixture.nativeElement.textContent).not.toContain('createSurface');
  });
});
