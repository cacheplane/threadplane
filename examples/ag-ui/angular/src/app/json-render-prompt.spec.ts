/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import type { Spec } from '@json-render/core';
import { a2uiBasicCatalog } from '@threadplane/angular/a2ui';
import { ChatGenerativeUiComponent } from '@threadplane/angular/chat';
import { toRenderRegistry } from '@threadplane/angular/render';

// The json-render system prompt teaches the model by example. Whatever the
// example says, the model copies, so the example must render correctly in the
// app's own catalog: a prop the catalog does not read is a blank in the UI.
const PROMPT_PATH = resolve(__dirname, '../../../python/src/schemas/json_render.py');

function promptExample(): Spec {
  const source = readFileSync(PROMPT_PATH, 'utf8');
  const section = source.split('## Minimal Working Example')[1] ?? '';
  const json = /```json\n([\s\S]*?)\n```/.exec(section)?.[1];
  if (!json) throw new Error(`No example spec found in ${PROMPT_PATH}`);
  return JSON.parse(json) as Spec;
}

async function render(spec: Spec): Promise<HTMLElement> {
  TestBed.configureTestingModule({ imports: [ChatGenerativeUiComponent] });
  const fixture = TestBed.createComponent(ChatGenerativeUiComponent);
  fixture.componentRef.setInput('registry', toRenderRegistry(a2uiBasicCatalog()));
  fixture.componentRef.setInput('spec', spec);
  fixture.detectChanges();
  TestBed.flushEffects();
  fixture.detectChanges();
  // Generative UI renders in a @defer block: let it load.
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('json-render prompt example', () => {
  it('renders every Button with a visible label', async () => {
    const spec = promptExample();
    const buttons = Object.values(spec.elements).filter(el => el.type === 'Button');
    expect(buttons.length).toBeGreaterThan(0);

    const host = await render(spec);
    const rendered = Array.from(host.querySelectorAll('button.a2ui-btn'));
    expect(rendered).toHaveLength(buttons.length);
    for (const button of rendered) expect(button.textContent?.trim()).not.toBe('');
  });

  it('shows the ChoicePicker selection seeded from state', async () => {
    const spec = promptExample();
    const picker = Object.values(spec.elements).find(el => el.type === 'ChoicePicker');
    expect(picker).toBeDefined();

    const host = await render(spec);
    const checked = Array.from(
      host.querySelectorAll<HTMLInputElement>('.a2ui-cp input:checked'),
      input => input.closest('label')?.textContent?.trim(),
    );
    expect(checked).toEqual(['5']);
  });
});
