import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChatMessageActionsComponent } from './chat-message-actions.component';

describe('ChatMessageActionsComponent — Regenerate', () => {
  function render() {
    const fixture = TestBed.createComponent(ChatMessageActionsComponent);
    fixture.componentRef.setInput('content', 'An answer');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const regenerate = () => root.querySelector<HTMLButtonElement>('button[aria-label="Regenerate response"]');
    const labels = () => Array.from(root.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'));
    return { fixture, regenerate, labels };
  }

  it('groups independent tab stops under a shared name', () => {
    const { fixture } = render();
    expect(fixture.nativeElement.getAttribute('role')).toBe('group');
    expect(fixture.nativeElement.getAttribute('aria-label')).toBe('Message actions');
  });

  it('offers Regenerate by default and emits when it is activated', () => {
    const { fixture, regenerate, labels } = render();
    let emitted = 0;
    fixture.componentInstance.regenerate.subscribe(() => emitted++);
    expect(labels()).toEqual(['Regenerate response', 'Copy to clipboard', 'Thumbs up', 'Thumbs down']);
    regenerate()!.click();
    expect(emitted).toBe(1);
  });

  it('reports the resulting rating, including clears, without changing the clicked-button event', () => {
    const { fixture } = render();
    const clicks: string[] = [];
    const ratings: (string | null)[] = [];
    fixture.componentInstance.rate.subscribe(value => clicks.push(value));
    fixture.componentInstance.rating.subscribe(value => ratings.push(value));
    const up = fixture.nativeElement.querySelector('[aria-label="Thumbs up"]');
    up.click();
    up.click();
    fixture.detectChanges();
    expect(clicks).toEqual(['up', 'up']);
    expect(ratings).toEqual(['up', null]);
    expect(up.getAttribute('aria-pressed')).toBe('false');
  });

  it('removes the temporary textarea and restores focus when the selection copy throws', async () => {
    const { fixture } = render();
    const copy = fixture.nativeElement.querySelector('[aria-label="Copy to clipboard"]');
    const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
    const textareas = document.querySelectorAll('textarea').length;
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => { throw new Error('Copy unavailable'); },
    });
    try {
      copy.focus();
      copy.click();
      await fixture.whenStable();
      expect(document.querySelectorAll('textarea')).toHaveLength(textareas);
      expect(document.activeElement).toBe(copy);
      expect(copy.getAttribute('aria-label')).toBe('Copy to clipboard');
    } finally {
      if (original) Object.defineProperty(document, 'execCommand', original);
      else Reflect.deleteProperty(document, 'execCommand');
    }
  });

  it('disables Regenerate, and nothing else, while disabled', () => {
    const { fixture, regenerate } = render();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(regenerate()!.disabled).toBe(true);
    expect(regenerate()!.getAttribute('aria-disabled')).toBe('true');
    const others = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).slice(1);
    expect(others.every((button) => !button.disabled)).toBe(true);
  });

  it('offers no Regenerate control when canRegenerate is false, and keeps the other actions', () => {
    const { fixture, regenerate, labels } = render();
    fixture.componentRef.setInput('canRegenerate', false);
    fixture.detectChanges();
    expect(regenerate()).toBeNull();
    expect(labels()).toEqual(['Copy to clipboard', 'Thumbs up', 'Thumbs down']);

    fixture.componentRef.setInput('canRegenerate', true);
    fixture.detectChanges();
    expect(regenerate()).not.toBeNull();
  });

  it('offers no Copy control when canCopy is false, and keeps the other actions', () => {
    const { fixture, labels } = render();
    expect(labels()).toContain('Copy to clipboard');
    fixture.componentRef.setInput('canCopy', false);
    fixture.detectChanges();
    expect(labels()).toEqual(['Regenerate response', 'Thumbs up', 'Thumbs down']);
  });
});

describe('ChatMessageActionsComponent — Edit (user-message variant)', () => {
  function render(canEdit: boolean) {
    const fixture = TestBed.createComponent(ChatMessageActionsComponent);
    fixture.componentRef.setInput('variant', 'user');
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const edit = () => root.querySelector<HTMLButtonElement>('button[aria-label="Edit message"]');
    const labels = () => Array.from(root.querySelectorAll('button')).map((button) => button.getAttribute('aria-label'));
    return { fixture, edit, labels };
  }

  it('offers only Edit under a user message, titled "Edit", and emits when it is activated', () => {
    const { fixture, edit, labels } = render(true);
    let emitted = 0;
    fixture.componentInstance.edit.subscribe(() => emitted++);
    expect(labels()).toEqual(['Edit message']);
    expect(edit()!.getAttribute('title')).toBe('Edit');
    edit()!.click();
    expect(emitted).toBe(1);
  });

  it('offers no Edit control when canEdit is false', () => {
    const { labels } = render(false);
    expect(labels()).toEqual([]);
  });

  it('disables Edit while disabled', () => {
    const { fixture, edit } = render(true);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(edit()!.disabled).toBe(true);
  });

  it('never offers Edit under an assistant message', () => {
    const fixture = TestBed.createComponent(ChatMessageActionsComponent);
    fixture.componentRef.setInput('canEdit', true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('button[aria-label="Edit message"]')).toBeNull();
  });
});
