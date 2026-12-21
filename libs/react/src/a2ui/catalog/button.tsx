import { useContext, useEffect } from 'react';
import type { RenderViewProps } from '../../render/index.js';
import {
  A2uiActionContext,
  A2uiModalTriggerContext,
} from '../surface-context.js';

const VARIANTS = ['primary', 'borderless'];

/**
 * A2UI Button: a native button around its child. Pressing it sends its event
 * action, or runs its function-call action, through the surface. It is
 * disabled when the surface cannot dispatch it. A Modal trigger can open
 * locally, but still respects its own validation checks.
 */
export function A2uiButton({ props, children, elementKey }: RenderViewProps) {
  const { actionable, act, error } = useContext(A2uiActionContext);
  const trigger = useContext(A2uiModalTriggerContext);
  const claim = trigger?.claim;
  useEffect(() => claim?.(), [claim]);
  const sends = actionable(elementKey);
  const variant = props['variant'];
  return (
    <button
      type="button"
      className={`a2ui-btn a2ui-btn--${
        typeof variant === 'string' && VARIANTS.includes(variant)
          ? variant
          : 'default'
      }`}
      disabled={
        props['disabled'] === true ||
        (!sends && (trigger === null || !!error(elementKey)))
      }
      aria-haspopup={trigger === null ? undefined : 'dialog'}
      aria-expanded={trigger === null ? undefined : trigger.expanded}
      onClick={() => {
        if (sends) act(elementKey);
        trigger?.open();
      }}
    >
      {children}
    </button>
  );
}
