import { afterEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ChatMessageEditorComponent } from './chat-message-editor.component';

describe('ChatMessageEditorComponent', () => {
  afterEach(() => document.body.replaceChildren());

  function render(content: string, notice?: string) {
    const fixture = TestBed.createComponent(ChatMessageEditorComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('content', content);
    if (notice !== undefined) fixture.componentRef.setInput('notice', notice);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const textarea = () => root.querySelector('textarea')!;
    const button = (name: string) =>
      Array.from(root.querySelectorAll('button')).find((b) => b.textContent!.trim() === name)!;
    const sent: string[] = [];
    let cancelled = 0;
    fixture.componentInstance.send.subscribe((text) => sent.push(text));
    fixture.componentInstance.cancel.subscribe(() => cancelled++);
    const type = (value: string) => {
      textarea().value = value;
      textarea().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const key = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      textarea().dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    return { fixture, root, textarea, button, sent, cancelled: () => cancelled, type, key };
  }

  it('opens with the content in a focused textarea, and Cancel and Send buttons', () => {
    const { textarea, button } = render('Original prompt');
    expect(textarea().value).toBe('Original prompt');
    expect(document.activeElement).toBe(textarea());
    expect(button('Cancel')).toBeDefined();
    expect(button('Send')).toBeDefined();
  });

  it('cancels on Escape and on the Cancel button', () => {
    const { key, button, cancelled, sent } = render('Original');
    const escape = key({ key: 'Escape' });
    expect(cancelled()).toBe(1);
    expect(escape.defaultPrevented).toBe(true);
    button('Cancel').click();
    expect(cancelled()).toBe(2);
    expect(sent).toEqual([]);
  });

  it('sends the text with Ctrl+Enter, Meta+Enter and the Send button', () => {
    const { type, key, button, sent } = render('Original');
    type('Edited');
    key({ key: 'Enter', ctrlKey: true });
    key({ key: 'Enter', metaKey: true });
    button('Send').click();
    expect(sent).toEqual(['Edited', 'Edited', 'Edited']);
  });

  it('leaves plain Enter to insert a newline', () => {
    const { key, sent, cancelled } = render('Original');
    const enter = key({ key: 'Enter' });
    expect(enter.defaultPrevented).toBe(false);
    expect(sent).toEqual([]);
    expect(cancelled()).toBe(0);
  });

  it('disables Send, and ignores Ctrl+Enter, for whitespace-only text', () => {
    const { type, key, button, sent } = render('Original');
    type('   \n ');
    expect(button('Send').disabled).toBe(true);
    key({ key: 'Enter', ctrlKey: true });
    expect(sent).toEqual([]);
    type('x');
    expect(button('Send').disabled).toBe(false);
  });

  it('shows the notice when given, and nothing when not', () => {
    const without = render('Original');
    expect(without.root.textContent).not.toContain('Later messages will be removed');
    document.body.replaceChildren();

    const withNotice = render('Original', 'Later messages will be removed');
    expect(withNotice.root.textContent).toContain('Later messages will be removed');
  });
});
