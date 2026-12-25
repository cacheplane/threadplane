import { useId, type CSSProperties } from 'react';
import {
  accent,
  Glyph,
  text,
  update,
  useFeedback,
  type ViewProps,
} from './shared.js';

export function Slider({ node }: ViewProps) {
  const { props, accessibility } = node;
  const min = Number(props['min'] ?? 0);
  const max = Math.max(min, Number(props['max'] ?? 100));
  const clamp = (value: number) => Math.max(min, Math.min(max, value));
  const step = Number(props['step']) > 0 ? Number(props['step']) : 1;
  const start = clamp(Number(props['value'] ?? min));
  const end = clamp(Number(props['endValue'] ?? max));
  const range = props['variant'] === 'range';
  const centered = props['variant'] === 'centered';
  const discrete = props['variant'] === 'discrete';
  const vertical = props['orientation'] === 'vertical';
  const label = accessibility.label || 'Value';
  const suffix = label[0].toLowerCase() + label.slice(1);
  const { attributes, feedback } = useFeedback(node);
  const list = useId();
  const position = (value: number) =>
    Math.min(100, Math.max(0, ((value - min) / (max - min || 1)) * 100));
  const thumb = position(start);
  const other = range ? position(end) : centered ? 50 : 0;
  const track = {
    '--start': Math.min(thumb, other) + '%',
    '--end': Math.max(thumb, other) + '%',
  } as CSSProperties;
  const stops = Math.floor((max - min) / step);
  return (
    <div
      className="a2ui-foundation-range"
      data-size={text(props['size'])}
      data-vertical={vertical}
      style={accent(props['activeTrackColor'])}
    >
      <div>
        {label}
        <span>{range ? start + ' – ' + end : start}</span>
      </div>
      <div className="a2ui-foundation-track" style={track}>
        {(range ? ['value', 'endValue'] : ['value']).map((field) => {
          const lower = field === 'value';
          return (
            <input
              key={field}
              type="range"
              min={min}
              max={max}
              step={step}
              value={lower ? start : end}
              list={discrete ? list : undefined}
              aria-label={
                range ? (lower ? 'Minimum ' : 'Maximum ') + suffix : label
              }
              aria-orientation={vertical ? 'vertical' : 'horizontal'}
              aria-description={accessibility.description}
              {...attributes}
              disabled={!node.canEdit(field)}
              onChange={(event) => {
                const value = event.currentTarget.valueAsNumber;
                update(
                  node,
                  field,
                  !range
                    ? value
                    : lower
                    ? Math.min(value, end)
                    : Math.max(value, start),
                  event.nativeEvent
                );
              }}
            />
          );
        })}
        {discrete && (
          <datalist id={list}>
            {stops >= 0 &&
              stops <= 100 &&
              Array.from({ length: stops + 1 }, (_, i) => (
                <option key={i} value={min + i * step} />
              ))}
          </datalist>
        )}
      </div>
      <div>
        <span>
          <Glyph icon={props['leadingIcon']} />
          {text(props['leadingText']) || min}
        </span>
        <span>
          {text(props['trailingText']) || max}
          <Glyph icon={props['trailingIcon']} />
        </span>
      </div>
      {feedback}
    </div>
  );
}
