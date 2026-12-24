import { useId } from 'react';
import { a2uiDateTimeInput } from '@threadplane/a2ui/v1';
import type { RenderViewProps } from '../../render/index.js';
import { useA2uiInputWriter } from '../surface-context.js';
import { useA2uiCheckError } from './check-error.js';

const NAMES = {
  date: 'Date',
  time: 'Time',
  'datetime-local': 'Date and time',
};

/**
 * A2UI DateTimeInput: a labelled native date, time or date-and-time input,
 * chosen by `enableDate` and `enableTime`, bounded by `min`
 * and `max`. Each change writes the input's own value (local, no zone:
 * `YYYY-MM-DD`, `HH:mm` or `YYYY-MM-DDTHH:mm`) to the data model path its
 * `value` is bound to; an input with a literal value, or in a read-only
 * surface, cannot be edited.
 */
export function A2uiDateTimeInput({
  props,
  bindings,
  elementKey,
  set,
}: RenderViewProps) {
  const id = useId();
  const error = useA2uiCheckError(elementKey);
  const { editable, write } = useA2uiInputWriter(set);
  const path = bindings?.['value'];
  const native = a2uiDateTimeInput(props);
  const label = typeof props['label'] === 'string' ? props['label'] : '';
  return (
    <div className="a2ui-dti">
      {label === '' ? null : (
        <label htmlFor={id} className="a2ui-dti__label">
          {label}
        </label>
      )}
      <input
        id={id}
        className="a2ui-dti__input"
        step={native.type === 'date' ? undefined : 'any'}
        {...native}
        readOnly={!editable || path === undefined}
        aria-label={label === '' ? NAMES[native.type] : undefined}
        {...error.control}
        onChange={(event) => write(path, event.currentTarget.value)}
      />
      {error.message}
    </div>
  );
}
