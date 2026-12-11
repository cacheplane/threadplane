import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MessageEditor, type MessageEditorProps } from './index';

afterEach(cleanup);

function setup(props: Partial<MessageEditorProps> = {}) {
  const sent: string[] = [];
  let cancelled = 0;
  const view = render(
    <MessageEditor
      content="Original"
      onSend={(text) => sent.push(text)}
      onCancel={() => cancelled++}
      {...props}
    />
  );
  const textarea = () =>
    view.getByRole('textbox', { name: 'Message text' }) as HTMLTextAreaElement;
  const button = (name: string) =>
    view.getByRole('button', { name }) as HTMLButtonElement;
  const type = (value: string) =>
    fireEvent.change(textarea(), { target: { value } });
  const key = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    textarea().dispatchEvent(event);
    return event;
  };
  return {
    view,
    textarea,
    button,
    type,
    key,
    sent,
    cancelled: () => cancelled,
  };
}

describe('MessageEditor', () => {
  it('opens with the content in a focused textarea, caret at the end, and Cancel and Send buttons', () => {
    const { textarea, button } = setup({ content: 'Original prompt' });
    expect(textarea().value).toBe('Original prompt');
    expect(document.activeElement).toBe(textarea());
    expect(textarea().selectionStart).toBe('Original prompt'.length);
    expect(textarea().selectionEnd).toBe('Original prompt'.length);
    expect(button('Cancel')).toBeTruthy();
    expect(button('Send')).toBeTruthy();
  });

  it('cancels on Escape and on the Cancel button', () => {
    const { key, button, cancelled, sent } = setup();
    const escape = key({ key: 'Escape' });
    expect(cancelled()).toBe(1);
    expect(escape.defaultPrevented).toBe(true);
    fireEvent.click(button('Cancel'));
    expect(cancelled()).toBe(2);
    expect(sent).toEqual([]);
  });

  it('sends the text with Ctrl+Enter, Meta+Enter and the Send button', () => {
    const { type, key, button, sent } = setup();
    type('Edited');
    key({ key: 'Enter', ctrlKey: true });
    key({ key: 'Enter', metaKey: true });
    fireEvent.click(button('Send'));
    expect(sent).toEqual(['Edited', 'Edited', 'Edited']);
  });

  it('leaves plain Enter to insert a newline', () => {
    const { key, sent, cancelled } = setup();
    const enter = key({ key: 'Enter' });
    expect(enter.defaultPrevented).toBe(false);
    expect(sent).toEqual([]);
    expect(cancelled()).toBe(0);
  });

  it('ignores keys while an input method is composing', () => {
    const { key, sent, cancelled } = setup();
    key({ key: 'Escape', isComposing: true });
    key({ key: 'Enter', ctrlKey: true, isComposing: true });
    // Some browsers report composition only through keyCode 229.
    key({ key: 'Escape', keyCode: 229 } as KeyboardEventInit);
    key({ key: 'Enter', ctrlKey: true, keyCode: 229 } as KeyboardEventInit);
    expect(cancelled()).toBe(0);
    expect(sent).toEqual([]);
  });

  it('disables Send, and ignores Ctrl+Enter, for whitespace-only text', () => {
    const { type, key, button, sent } = setup();
    type('   \n ');
    expect(button('Send').disabled).toBe(true);
    key({ key: 'Enter', ctrlKey: true });
    expect(sent).toEqual([]);
    type('x');
    expect(button('Send').disabled).toBe(false);
  });

  it('shows the notice when given, linked to the textarea as its description, and nothing when not', () => {
    const without = setup();
    expect(without.view.container.textContent).not.toContain(
      'Later messages will be removed'
    );
    expect(without.textarea().hasAttribute('aria-describedby')).toBe(false);
    cleanup();

    const withNotice = setup({ notice: 'Later messages will be removed' });
    const describedBy = withNotice.textarea().getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent?.trim()).toBe(
      'Later messages will be removed'
    );
  });

  it('names the textarea "Message text"', () => {
    const { textarea } = setup();
    expect(textarea().getAttribute('aria-label')).toBe('Message text');
  });

  it('disables Send and Ctrl+Enter while disabled, keeping the text', () => {
    const { view, type, key, button, sent, textarea } = setup();
    type('Edited');
    const rerender = (disabled: boolean) =>
      view.rerender(
        <MessageEditor
          content="Original"
          disabled={disabled}
          onSend={(text) => sent.push(text)}
          onCancel={() => undefined}
        />
      );
    rerender(true);
    expect(button('Send').disabled).toBe(true);
    key({ key: 'Enter', ctrlKey: true });
    expect(sent).toEqual([]);
    expect(textarea().value).toBe('Edited');

    rerender(false);
    fireEvent.click(button('Send'));
    expect(sent).toEqual(['Edited']);
  });
});
