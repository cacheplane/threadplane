import { useId, useLayoutEffect, useRef } from 'react';
import {
  accessible,
  container,
  Glyph,
  text,
  type ViewProps,
} from './shared.js';

export function Dialog({ node, renderSlot }: ViewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const { props } = node;
  const title = text(props['title']);
  const supporting = text(props['supportingText']);
  const id = useId();
  const open = props['open'] === true && props['visible'] !== false;
  const editable = node.canEdit('open');
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!open || !editable || !panel) return;
    const trigger = panel.ownerDocument.activeElement;
    if (panel.showModal) panel.showModal();
    else panel.open = true;
    return () => {
      if (panel.close) panel.close();
      else panel.open = false;
      if (
        trigger instanceof HTMLElement &&
        trigger.isConnected &&
        trigger !== panel.ownerDocument.body
      )
        trigger.focus();
      else fallback.current?.focus();
    };
  }, [open, editable]);
  return (
    <>
      <div
        className="a2ui-foundation-trigger"
        tabIndex={-1}
        ref={fallback}
        onClickCapture={(event) => {
          // WebKit does not focus buttons on pointer activation. Record the
          // invoking control before showModal moves focus into the dialog.
          if (event.target instanceof Element)
            event.target
              .closest<HTMLElement>('button, [role="button"]')
              ?.focus({ preventScroll: true });
        }}
      >
        {renderSlot('trigger')}
      </div>
      <dialog
        ref={dialog}
        className="a2ui-foundation-dialog"
        style={container(props)}
        data-variant={text(props['variant'])}
        {...accessible(node, title || 'Dialog')}
        aria-describedby={supporting ? id : undefined}
        open={open && !editable}
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.stopPropagation();
        }}
        onCancel={(event) => {
          event.preventDefault();
          node.write('open', false);
        }}
      >
        <Glyph icon={props['icon']} />
        {title && <h2>{title}</h2>}
        {supporting && <p id={id}>{supporting}</p>}
        {renderSlot('children')}
        <div className="a2ui-foundation-actions">
          {editable && (
            <button type="button" onClick={() => node.write('open', false)}>
              Back
            </button>
          )}
          {renderSlot('actions')}
        </div>
      </dialog>
    </>
  );
}
