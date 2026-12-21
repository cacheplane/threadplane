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
  } as CSSProperties;
}

/** Maps custom:<name> tokens to host-rendered decorative icons within a surface. */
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
