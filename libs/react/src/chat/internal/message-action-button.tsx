import type { ComponentPropsWithoutRef } from 'react';

/** Shared layout for the built-in icon buttons, including their visible fallback without CSS. */
export function MessageActionButton({
  title,
  children,
  className = '',
  ...props
}: ComponentPropsWithoutRef<'button'> & { readonly title: string }) {
  return (
    <button
      type="button"
      className={`tp-message-actions__action tp-message-actions__action--icon-only${
        className && ' ' + className
      }`}
      title={title}
      {...props}
    >
      <span className="tp-message-actions__icon" aria-hidden="true">
        {children}
      </span>
      <span className="tp-message-actions__label">{title}</span>
    </button>
  );
}
