import { useId } from 'react';
import type { RenderViewProps } from '../../render/index.js';
import { useA2uiInputWriter } from '../surface-context.js';
import { useA2uiCheckError } from './check-error.js';

const finite = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * A2UI Slider: a labelled native range input between `min` and `max`. Each
 * movement is written as a number to the data model path its `value` is bound
 * to; a slider with a literal value, or in a read-only surface, is disabled.
 */
export function A2uiSlider({
  props,
  bindings,
  elementKey,
  set,
}: RenderViewProps) {
  const id = useId();
  const error = useA2uiCheckError(elementKey);
  const { editable, write } = useA2uiInputWriter(set);
  const path = bindings?.['value'];
  const min = finite(props['min'], 0);
  const max = Math.max(min, finite(props['max'], 100));
  const value = Math.min(max, Math.max(min, finite(props['value'], min)));
  // A2UI surfaces always project a step. Without one, as in a JSON Render
  // spec, the native step of 1 applies.
  const step =
    props['step'] === 'any' ? 'any' : finite(props['step'], 0) || undefined;
  const label = typeof props['label'] === 'string' ? props['label'] : '';
  return (
    <div className="a2ui-slider">
      {label === '' ? null : (
        <label htmlFor={id} className="a2ui-slider__label">
          {`${label}: ${value}`}
        </label>
      )}
      <input
        id={id}
        type="range"
        className="a2ui-slider__input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={!editable || path === undefined}
        aria-label={label === '' ? 'Value' : undefined}
        {...error.control}
        onChange={(event) => write(path, Number(event.currentTarget.value))}
      />
      {error.message}
    </div>
  );
}
