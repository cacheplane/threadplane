'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { classNames } from './internal/class-names.js';

/** The text to edit, an optional notice, and where Send and Cancel go. */
export interface MessageEditorProps {
  /** The message text the editor opens with. */
  readonly content: string;
  /** A one-line notice under the textarea, such as "Later messages will be removed". */
  readonly notice?: string;
  /** Disables Send (and Ctrl/Cmd+Enter), as while the agent runs; the text is kept. */
  readonly disabled?: boolean;
  /** Called with the edited text when the person sends it. */
  readonly onSend: (text: string) => void;
  /** Called when the person cancels the edit. */
  readonly onCancel: () => void;
  readonly className?: string;
}

/**
 * Inline editor for a sent user message: a textarea holding the text, an
 * optional one-line notice, and "Cancel" and "Send". Focus enters the textarea
 * when it opens, with the caret at the end. Escape cancels, Ctrl+Enter or
 * Cmd+Enter sends, and plain Enter inserts a newline. Send is disabled while
 * the text is only whitespace and while `disabled`. A notice is linked to the
 * textarea as its description.
 */
export function MessageEditor({
  content,
  notice,
  disabled = false,
  onSend,
  onCancel,
  className,
}: MessageEditorProps) {
  const [draft, setDraft] = useState(content);
  const field = useRef<HTMLTextAreaElement>(null);
  const noticeId = `${useId()}-notice`;
  const canSend = !disabled && draft.trim() !== '';
  useEffect(() => {
    const textarea = field.current;
    if (!textarea) return;
    textarea.focus();
    // Start at the end of the text, where an edit usually begins.
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, []);
  const send = () => {
    if (canSend) onSend(draft);
  };
  return (
    <div className={classNames('tp-message-editor', className)}>
      <textarea
        ref={field}
        className="tp-message-editor__field"
        aria-label="Message text"
        aria-describedby={notice ? noticeId : undefined}
        dir="auto"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          )
            return;
          if (event.key === 'Escape') {
            event.preventDefault();
            // The edit, not an enclosing popup or drawer, is what Escape closes.
            event.stopPropagation();
            onCancel();
            return;
          }
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            send();
          }
        }}
      />
      {notice ? (
        <p className="tp-message-editor__notice" id={noticeId}>
          {notice}
        </p>
      ) : null}
      <div className="tp-message-editor__actions">
        <button
          type="button"
          className="tp-message-editor__button"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="tp-message-editor__button tp-message-editor__button--send"
          disabled={!canSend}
          onClick={send}
        >
          Send
        </button>
      </div>
    </div>
  );
}
