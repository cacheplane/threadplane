import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RenderElementComponent } from '@threadplane/angular/render';
import { describe, it, expect } from 'vitest';
import { A2uiTabsComponent } from './tabs.component';

@Component({ selector: 'render-element', template: '{{ elementKey() }}' })
class Panel {
  readonly elementKey = input('');
  readonly spec = input<unknown>();
}

describe('A2uiTabsComponent', () => {
  function render() {
    TestBed.overrideComponent(A2uiTabsComponent, {
      remove: { imports: [RenderElementComponent] },
      add: { imports: [Panel] },
    });
    const fixture = TestBed.createComponent(A2uiTabsComponent);
    fixture.componentRef.setInput('spec', { elements: {} });
    fixture.componentRef.setInput('childKeys', ['stay', 'trip', 'news']);
    fixture.componentRef.setInput('tabTitles', ['Stay', 'Trip', 'News']);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const tabs = root.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const panel = root.querySelector<HTMLElement>('[role="tabpanel"]')!;
    return { fixture, tabs, panel, list: root.querySelector<HTMLElement>('[role="tablist"]')! };
  }

  it('links tabs and the active panel and resets removed selections', () => {
    const { fixture, tabs, panel } = render();
    expect(Array.from(tabs, tab => tab.tabIndex)).toEqual([0, -1, -1]);
    tabs[2].click();
    fixture.detectChanges();
    expect(panel.textContent).toBe('news');
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[2].id);
    expect(tabs[2].getAttribute('aria-controls')).toBe(panel.id);
    expect(tabs[2].type).toBe('button');
    fixture.componentRef.setInput('childKeys', ['stay']);
    fixture.componentRef.setInput('tabTitles', ['Stay']);
    fixture.detectChanges();
    expect(panel.textContent).toBe('stay');
    expect(tabs[0].tabIndex).toBe(0);
  });

  it('moves focus in reading order and leaves modified keys alone', () => {
    const { fixture, tabs, list, panel } = render();
    list.style.direction = 'rtl';
    tabs[0].focus();
    const press = (ctrlKey: boolean) => {
      const key = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey, bubbles: true, cancelable: true });
      document.activeElement?.dispatchEvent(key);
      fixture.detectChanges();
      return key.defaultPrevented;
    };
    expect(press(true)).toBe(false);
    expect(panel.textContent).toBe('stay');
    expect(press(false)).toBe(true);
    expect(document.activeElement).toBe(tabs[2]);
    expect(panel.textContent).toBe('news');
  });
});
