import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ExampleSplitLayoutComponent } from './example-split-layout.component';

@Component({
  imports: [ExampleSplitLayoutComponent],
  template: `
    <example-split-layout example="render/spec-rendering" title="Render Spec" description="Watch a sample render.">
      <div header>Samples</div>
      <div primary>Output</div>
      <pre secondary>JSON source</pre>
      <button footer type="button">Play</button>
    </example-split-layout>
  `,
})
class RenderHost {}

describe('ExampleSplitLayoutComponent', () => {
  it('keeps playback controls outside both switchable panes', () => {
    const fixture = TestBed.createComponent(RenderHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('header h1')?.textContent).toBe('Render Spec');
    expect(el.querySelector('dialog p')?.textContent).toBe('Watch a sample render.');
    expect(el.querySelector('.ex-header [header]')?.textContent).toBe('Samples');
    expect(el.querySelector('.ex-task [primary]')?.textContent).toBe('Output');
    const source = el.querySelector('aside[aria-label="JSON"] pre');
    expect(source?.textContent).toBe('JSON source');
    const playback = el.querySelector('.ex-body + .ex-transport button');
    expect(playback?.textContent).toBe('Play');
    const [output, json] = Array.from(el.querySelectorAll<HTMLButtonElement>('.ex-switch button'));
    expect(output.textContent?.trim()).toBe('Output');
    expect(json.textContent?.trim()).toBe('JSON');
    json.click();
    fixture.detectChanges();
    expect(json.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.ex-show-panel .ex-transport button')).toBe(playback);
    expect(el.querySelector('aside pre')).toBe(source);
  });
});
