import {
  createContext,
  useContext,
  useId,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  foundationColor,
  foundationIcon,
  foundationShape,
} from '@threadplane/a2ui/foundation';
import type { A2uiNode, Json } from '@threadplane/a2ui/v1';
export type { A2uiV1ViewProps as ViewProps } from '../v1/index.js';

export type Properties = A2uiNode['props'];
export const text = (value: unknown) =>
  typeof value === 'string' ? value : '';
export const entries = (value: unknown): Properties[] =>
  Array.isArray(value)
    ? value.map((item) =>
        typeof item === 'string'
          ? { label: item, value: item }
          : item && typeof item === 'object'
          ? item
          : {}
      )
    : [];
export function accessible(node: A2uiNode, fallback?: string) {
  return {
    'aria-label': node.accessibility.label || fallback,
    'aria-description': node.accessibility.description,
  };
}

export function useFeedback(node: A2uiNode, helper?: string, error?: string) {
  const id = useId();
  const issue = node.errors.join(' ') || error;
  const hints = node.props['hints'];
  const message =
    issue || helper || (Array.isArray(hints) ? hints.join(' ') : '');
  return {
    attributes: {
      'aria-describedby': message ? id : undefined,
      'aria-invalid': issue ? true : undefined,
    },
    feedback: message && (
      <small
        id={id}
        className="a2ui-foundation-note"
        role={issue ? 'alert' : undefined}
      >
        {message}
      </small>
    ),
  };
}

export function update(
  node: A2uiNode,
  field: string,
  value: Json,
  event: Event
) {
  if (!node.canEdit(field)) return;
  node.write(field, value);
  if (node.hasAction()) void node.press(event);
}

export function container(props: Properties): CSSProperties {
  const background = props['containerColor'];
  return {
    backgroundColor: foundationColor(background),
    color:
      foundationColor(props['contentColor']) ??
      (typeof background === 'string'
        ? foundationColor(background + '-foreground')
        : undefined),
    borderRadius: foundationShape(props['containerShape']),
  };
}

export function accent(value: unknown): CSSProperties {
  return {
    '--foundation-accent': foundationColor(value) ?? 'var(--a2ui-primary)',
    '--foundation-on-accent':
      foundationColor(text(value) + '-foreground') ?? 'var(--a2ui-on-primary)',
  } as CSSProperties;
}

// Controls must remain readable even when the host has no symbol font.
const controlIcons: Record<string, string> = {
  'sys-icon-check': 'M4 12l5 5L20 6l1.4 1.4L9 19.8 2.6 13.4z',
  'sys-icon-close': 'M6 4.6 12 10.6 18 4.6 19.4 6 13.4 12 19.4 18 18 19.4 12 13.4 6 19.4 4.6 18 10.6 12 4.6 6z',
  'sys-icon-search': 'M10 2a8 8 0 1 0 4.9 14.3l5.7 5.7 1.4-1.4-5.7-5.7A8 8 0 0 0 10 2m0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12',
};

/** Maps custom and built-in tokens to host-rendered decorative icons within a surface. */
export const FoundationIcons = createContext<
  Readonly<Record<string, ReactNode>>
>({});

export function Glyph({ icon }: { icon: unknown }) {
  const icons = useContext(FoundationIcons);
  const token = text(icon);
  if (!token) return null;
  if (Object.hasOwn(icons, token))
    return (
      <span aria-hidden="true" className="a2ui-foundation-icon">
        {icons[token]}
      </span>
    );
  if (Object.hasOwn(controlIcons, token))
    return (
      <span aria-hidden="true" className="a2ui-foundation-icon">
        <svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor">
          <path d={controlIcons[token]} />
        </svg>
      </span>
    );
  const symbol = foundationIcon(token);
  return symbol ? (
    <span
      aria-hidden="true"
      className="a2ui-foundation-icon material-symbols-outlined"
    >
      {symbol}
    </span>
  ) : null;
}
