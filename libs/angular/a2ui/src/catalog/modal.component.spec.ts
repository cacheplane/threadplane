import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RenderElementComponent } from '@threadplane/angular/render';
import { describe, it, expect, vi } from 'vitest';
import { A2uiModalComponent } from './modal.component';

@Component({ selector: 'render-element', template: '{{ elementKey() }}' })
class RenderStub {
  readonly elementKey = input('');
  readonly spec = input<unknown>();
}

describe('A2uiModalComponent', () => {
  it('leaves Enter to the native trigger when v1 supplies opaque node keys', () => {
    TestBed.overrideComponent(A2uiModalComponent, {
      remove: { imports: [RenderElementComponent] },
      add: { imports: [RenderStub] },
    });
    const fixture = TestBed.createComponent(A2uiModalComponent);
    fixture.componentRef.setInput('childKeys', ['entry', 'content']);
    fixture.componentRef.setInput('spec', { elements: { entry: { type: 'Node' } } });
    fixture.componentRef.setInput('triggerIsButton', true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('.a2ui-modal__trigger');
    if (!trigger) throw new Error('Missing modal trigger');
    expect(trigger.hasAttribute('role')).toBe(false);
    expect(trigger.hasAttribute('tabindex')).toBe(false);
    const button = trigger.appendChild(document.createElement('button'));
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    button.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(root.querySelector('dialog')?.open).toBe(false);
  });

  it('opens named content and dismisses without accepting a generated action', () => {
    TestBed.overrideComponent(A2uiModalComponent, {
      remove: { imports: [RenderElementComponent] },
      add: { imports: [RenderStub] },
    });
    const fixture = TestBed.createComponent(A2uiModalComponent);
    const emit = vi.fn();
    fixture.componentRef.setInput('childKeys', ['entry', 'content']);
    fixture.componentRef.setInput('spec', { elements: {} });
    fixture.componentRef.setInput('emit', emit);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const dialog = root.querySelector('dialog')!;
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    const trigger = root.querySelector<HTMLElement>('.a2ui-modal__trigger')!;
    expect(trigger.textContent).toContain('entry');
    trigger.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBeTruthy();
    expect(dialog.textContent).toContain('content');
    const close = dialog.querySelector('button')!;
    expect(close.getAttribute('aria-label')).toBe('Close dialog');
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    close.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    expect(emit).not.toHaveBeenCalled();
  });
});
