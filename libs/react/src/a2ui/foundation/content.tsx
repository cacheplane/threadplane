import { useMemo, useState, type CSSProperties } from 'react';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import {
  foundationColor,
  foundationShape,
  safeMediaUrl,
} from '@threadplane/a2ui/foundation';
import { Markdown } from '../../markdown/index.js';
import {
  accessible,
  container,
  entries,
  Glyph,
  text,
  type ViewProps,
} from './shared.js';

function layout({ node }: ViewProps, padding = 'none') {
  const { props } = node;
  return {
    'data-spacing':
      text(props['spacing']) || (node.type === 'Row' ? 'extra-small' : 'small'),
    'data-padding': text(props['padding']) || padding,
    style: {
      justifyContent: text(props['justify']).replace(
        /[A-Z]/g,
        (c) => '-' + c.toLowerCase()
      ),
      alignItems: text(props['align']) || 'stretch',
    },
  };
}

export function Column(view: ViewProps) {
  return (
    <div
      className="a2ui-foundation-layout"
      {...accessible(view.node)}
      {...layout(view)}
    >
      {view.renderSlot('children')}
    </div>
  );
}

export function Row(view: ViewProps) {
  return (
    <div className="a2ui-foundation-row">
      <div
        className="a2ui-foundation-layout"
        data-overflow={text(view.node.props['overflow']) || 'none'}
        {...accessible(view.node)}
        {...layout(view)}
      >
        {view.renderSlot('children')}
      </div>
    </div>
  );
}

export function Text({ node }: ViewProps) {
  const value = text(node.props['text']);
  const style = text(node.props['textStyle']);
  const level = style === 'sys-typescale-headline' ? 2 : style === 'sys-typescale-title' ? 3 : undefined;
  const snapshot = useMemo(() => createA2uiTextSnapshot(value), [value]);
  return (
    <div
      className="a2ui-foundation-text"
      data-style={style}
      role={level ? 'heading' : undefined}
      aria-level={level}
      style={{ color: foundationColor(node.props['textColor']) }}
      {...accessible(node)}
    >
      <Markdown snapshot={snapshot} />
    </div>
  );
}

export function Icon({ node }: ViewProps) {
  const { props, accessibility } = node;
  return (
    <span
      role={accessibility.label ? 'img' : undefined}
      aria-hidden={!accessibility.label || undefined}
      {...accessible(node)}
      className="a2ui-foundation-symbol"
      data-size={text(props['size'])}
      style={{ color: foundationColor(props['iconColor']) }}
    >
      <Glyph icon={props['icon']} />
    </span>
  );
}

const sizes: Record<string, number> = {
  'extra-small': 40,
  small: 80,
  medium: 160,
  large: 320,
  'extra-large': 480,
};

export function Image({ node }: ViewProps) {
  const { props, accessibility } = node;
  const src = safeMediaUrl(props['url']);
  const edge = sizes[text(props['size'])];
  const [image, setImage] = useState<{ src: string; ratio: number }>();
  if (!src) return null;
  const width =
    edge && image?.src === src ? edge * Math.min(image.ratio, 1) : undefined;
  return (
    <img
      className="a2ui-foundation-image"
      src={src}
      alt={
        accessibility.hidden
          ? ''
          : accessibility.label || text(props['altText']) || 'Image'
      }
      aria-description={accessibility.description}
      style={{
        borderRadius: foundationShape(props['containerShape']),
        width,
        maxHeight: edge,
      }}
      onLoad={({ currentTarget }) => {
        if (edge && currentTarget.naturalHeight)
          setImage({
            src,
            ratio: currentTarget.naturalWidth / currentTarget.naturalHeight,
          });
      }}
    />
  );
}

export function Divider({ node }: ViewProps) {
  return (
    <hr
      className="a2ui-foundation-divider"
      data-variant={text(node.props['variant'])}
      aria-orientation={node.props['vertical'] ? 'vertical' : 'horizontal'}
      style={{ backgroundColor: foundationColor(node.props['dividerColor']) }}
      {...accessible(node)}
    />
  );
}

export function ProgressIndicator({ node }: ViewProps) {
  const { props } = node;
  const busy = props['behavior'] === 'indeterminate';
  const value = Math.max(0, Math.min(100, Number(props['value']) || 0));
  const circular = props['variant'] === 'circular';
  return (
    <div
      className="a2ui-foundation-progress"
      role="progressbar"
      aria-busy={busy}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={busy ? undefined : value}
      {...accessible(node, 'Progress')}
      data-variant={circular ? 'circular' : 'linear'}
      style={{ color: foundationColor(props['indicatorColor']) }}
    >
      {circular ? (
        <svg aria-hidden="true" viewBox="0 0 40 40" fill="none" strokeWidth="4">
          <circle cx="20" cy="20" r="17" stroke="var(--a2ui-outline)" />
          <circle
            cx="20"
            cy="20"
            r="17"
            stroke="currentColor"
            pathLength="100"
            strokeDasharray={`${busy ? 25 : value} 100`}
          />
        </svg>
      ) : (
        <span style={{ width: (busy ? 35 : value) + '%' }} />
      )}
    </div>
  );
}

export function Badge({ node, renderSlot }: ViewProps) {
  const { props } = node;
  const variant = text(props['variant']) || 'large';
  const label = text(props['text']);
  const child = node.slots['child']?.[0];
  const overlay =
    variant !== 'label' &&
    (child?.type === 'Icon' || child?.type === 'IconButton');
  return (
    <div className="a2ui-foundation-badge-anchor">
      {renderSlot('child')}
      <span
        className="a2ui-foundation-badge"
        role="status"
        data-overlay={overlay}
        data-variant={variant}
        style={container(props)}
        {...accessible(node)}
      >
        {variant === 'label' && (
          <>
            <Glyph icon={props['icon']} />
            {label}
          </>
        )}
        {variant === 'large' &&
          (Number(label) > 999
            ? '999+'
            : Array.from(label).slice(0, 4).join(''))}
      </span>
    </div>
  );
}

export function Banner({ node }: ViewProps) {
  const { props } = node;
  const content = text(props['title']) + '\n' + text(props['text']);
  const [closed, setClosed] = useState<string>();
  if (closed === content) return null;
  if (closed !== undefined) setClosed(undefined);
  const image = safeMediaUrl(props['image']);
  return (
    <section
      className="a2ui-foundation-banner"
      style={container(props)}
      {...accessible(node)}
    >
      {image ? (
        <img src={image} alt="" width="40" height="40" />
      ) : (
        <Glyph icon={props['icon']} />
      )}
      <div>
        {text(props['title']) && <strong>{text(props['title'])}</strong>}
        <div>{text(props['text'])}</div>
        {entries(props['actions']).map((action, index) => (
          <button
            type="button"
            key={index}
            disabled={!node.hasAction('actions', index)}
            onClick={(event) =>
              void node.press(event.nativeEvent, 'actions', index)
            }
          >
            {text(action['label'])}
          </button>
        ))}
      </div>
      {props['closeButton'] === true && (
        <button
          type="button"
          aria-label="Close"
          onClick={(event) => {
            if (node.canEdit('visible')) node.write('visible', false);
            else setClosed(content);
            if (node.hasAction('closeButton'))
              void node.press(event.nativeEvent, 'closeButton');
          }}
        >
          <Glyph icon="sys-icon-close" />
        </button>
      )}
    </section>
  );
}

export function Card(view: ViewProps) {
  const { node, renderSlot } = view;
  const { props } = node;
  const title = text(props['title']);
  const style: CSSProperties = container(props);
  return (
    <section
      {...layout(view, 'compact')}
      className="a2ui-foundation-layout a2ui-foundation-card"
      data-variant={text(props['variant']) || 'elevated'}
      style={style}
    >
      {node.hasAction() && (
        <button
          className="a2ui-foundation-card-action"
          type="button"
          disabled={node.disabled}
          {...accessible(node, title || 'Open card')}
          onClick={(event) => void node.press(event.nativeEvent)}
        />
      )}
      {title && <strong>{title}</strong>}
      {text(props['subtitle']) && <small>{text(props['subtitle'])}</small>}
      {renderSlot('children')}
    </section>
  );
}
