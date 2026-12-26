import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CompositionEvent,
  type KeyboardEvent,
  type CSSProperties,
} from 'react';
import {
  accent,
  accessible,
  container,
  Glyph,
  text,
  update,
  useFeedback,
  type ViewProps,
} from './shared.js';

type TextControl = HTMLInputElement | HTMLTextAreaElement;

export function TextField({ node }: ViewProps) {
  const { props } = node;
  const search = node.type === 'Search';
  const field = search ? 'inputText' : 'value';
  const value = text(props[field]);
  const composing = useRef(false);
  const [draft, setDraft] = useState<string>();
  const id = useId();
  const label = text(props['label']);
  const rows = Math.min(
    20,
    Math.max(1, Math.floor(Number(props['rows']) || 1))
  );
  const multiline = !!props['multiline'] || rows > 1;
  const pattern = text(props['validationRegexp']);
  const inputRef = useRef<HTMLInputElement>(null);
  const [mismatch, setMismatch] = useState(false);
  // Model updates change native validity without dispatching input events.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!composing.current) setMismatch(!!input && !input.validity.valid);
  }, [
    value,
    pattern,
    multiline,
    props['type'],
    props['disabled'],
    props['readOnly'],
  ]);
  const { attributes, feedback } = useFeedback(
    node,
    text(props[search ? 'supportingText' : 'helperText']),
    mismatch ? text(props['errorText']) || 'Invalid format' : undefined
  );
  const editable = node.canEdit(field);
  function commit(input: TextControl, event: Event) {
    const invalid = !input.validity.valid;
    setMismatch(invalid);
    if (!editable || input.value === value) return;
    node.write(field, input.value);
    if (!search && !invalid && node.hasAction()) void node.press(event);
  }
  const inputProps = {
    id,
    value: draft ?? value,
    readOnly: !!props['readOnly'] || !editable,
    disabled: !!props['disabled'],
    placeholder: text(props['placeholder']) || undefined,
    maxLength:
      typeof props['maxLength'] === 'number'
        ? Math.max(0, props['maxLength'])
        : undefined,
    'aria-required': !!props['showRequiredIndicator'] || undefined,
    ...accessible(node, label || (search ? 'Search' : 'Text')),
    ...attributes,
    onCompositionStart: (event: CompositionEvent<TextControl>) => {
      composing.current = true;
      setDraft(event.currentTarget.value);
    },
    onCompositionEnd: (event: CompositionEvent<TextControl>) => {
      composing.current = false;
      setDraft(undefined);
      commit(event.currentTarget, event.nativeEvent);
    },
    onChange: (event: ChangeEvent<TextControl>) => {
      if (composing.current) setDraft(event.currentTarget.value);
      else commit(event.currentTarget, event.nativeEvent);
    },
    onKeyDown: (event: KeyboardEvent<TextControl>) => {
      if (
        search &&
        event.key === 'Enter' &&
        !event.nativeEvent.isComposing &&
        !composing.current
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat && node.hasAction())
          void node.press(event.nativeEvent);
      }
    },
  };
  return (
    <div
      className="a2ui-foundation-field"
      style={accent(props['focusColor'])}
      data-variant={search ? 'search' : text(props['variant']) || 'outlined'}
    >
      {label && (
        <label htmlFor={id}>
          {label}
          {props['showRequiredIndicator'] === true && (
            <span aria-hidden="true"> *</span>
          )}
        </label>
      )}
      <div className="a2ui-foundation-box" style={container(props)}>
        <Glyph icon={props['leadingIcon']} />
        {text(props['prefixText'])}
        {multiline ? (
          <textarea
            {...inputProps}
            rows={props['rows'] === undefined ? 3 : rows}
          />
        ) : (
          <input
            ref={inputRef}
            {...inputProps}
            type={search ? 'search' : text(props['type']) || 'text'}
            pattern={pattern || undefined}
          />
        )}
        {text(props['suffixText'])}
        {search ? (
          <button
            aria-label="Search"
            type="button"
            disabled={!node.hasAction()}
            onClick={(event) => void node.press(event.nativeEvent)}
          >
            <Glyph icon={props['trailingIcon'] || 'sys-icon-search'} />
          </button>
        ) : (
          <Glyph icon={props['trailingIcon']} />
        )}
      </div>
      {feedback}
    </div>
  );
}

function isoDate(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function Datepicker({ node }: ViewProps) {
  const { props } = node;
  const variant = text(props['variant']) || 'picker';
  const range = variant.startsWith('range-');
  const picker = variant.endsWith('picker');
  const label = text(props['label']) || 'Date';
  const [draft, setDraft] = useState<{ field: string; value: string }>();
  const { attributes, feedback } = useFeedback(
    node,
    undefined,
    draft ? 'Enter a valid date in range (YYYY-MM-DD).' : undefined
  );
  return (
    <div
      className="a2ui-foundation-field"
      style={accent(props['selectionColor'])}
    >
      <span>{label}</span>
      <div className="a2ui-foundation-dates">
        {(range ? ['value', 'endDate'] : ['value']).map((field) => {
          const start = field === 'value';
          const min = [
            text(props['minDate']),
            !start ? text(props['value']) : '',
          ]
            .sort()
            .at(-1);
          const max = [
            text(props['maxDate']),
            range && start ? text(props['endDate']) : '',
          ]
            .filter(Boolean)
            .sort()[0];
          const name = node.accessibility.label || label;
          const showFeedback =
            !draft || draft.field === field || node.errors.length > 0;
          return (
            <input
              key={field}
              type={picker ? 'date' : 'text'}
              placeholder={text(props['placeholder']) || 'YYYY-MM-DD'}
              min={min || undefined}
              max={max}
              aria-label={range ? name + (start ? ' start' : ' end') : name}
              aria-description={node.accessibility.description}
              {...(showFeedback ? attributes : {})}
              value={draft?.field === field ? draft.value : text(props[field])}
              disabled={!node.canEdit(field)}
              onBlur={() => setDraft(undefined)}
              onChange={(event) => {
                const value = event.currentTarget.value;
                const valid =
                  !value ||
                  (isoDate(value) &&
                    (!min || value >= min) &&
                    (!max || value <= max));
                if (!valid) {
                  if (!picker) setDraft({ field, value });
                  return;
                }
                setDraft(undefined);
                update(node, field, value, event.nativeEvent);
              }}
            />
          );
        })}
      </div>
      {feedback}
    </div>
  );
}

const pad = (value: number) => String(value).padStart(2, '0');

export function Timepicker({ node }: ViewProps) {
  const { props } = node;
  const is24Hour = !!props['is24Hour'];
  const dial = props['variant'] !== 'input';
  const label = text(props['label']) || 'Time';
  const id = useId();
  const time = text(props['value']);
  const [hour, minute] = time.split(':').map(Number);
  const [draft, setDraft] = useState<string>();
  const [period, setPeriod] = useState('AM');
  const pm = time ? hour >= 12 : period === 'PM';
  const [minutes, setMinutes] = useState(false);
  const { attributes, feedback } = useFeedback(
    node,
    undefined,
    draft !== undefined ? 'Enter a valid time (HH:MM).' : undefined
  );
  const displayHour = is24Hour ? hour : hour % 12 || 12;
  const display = time ? pad(displayHour) + ':' + pad(minute) : '';
  const disabled = !node.canEdit('value');
  function select(h: number, m: number, event: Event) {
    setDraft(undefined);
    update(node, 'value', pad(h) + ':' + pad(m), event);
  }
  function asHour(h: number) {
    return is24Hour ? h : (h % 12) + (pm ? 12 : 0);
  }
  return (
    <div
      className="a2ui-foundation-field"
      style={accent(props['selectionColor'])}
    >
      <label htmlFor={id}>{label}</label>
      <div className="a2ui-foundation-time">
        <input
          type="text"
          id={id}
          value={draft ?? display}
          placeholder={text(props['placeholder']) || 'HH:MM'}
          {...accessible(node)}
          {...attributes}
          disabled={disabled}
          onBlur={() => setDraft(undefined)}
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (!value) {
              setDraft(undefined);
              update(node, 'value', '', event.nativeEvent);
              return;
            }
            const [h, m] = value.split(':').map(Number);
            if (
              !/^\d{1,2}:\d\d$/.test(value) ||
              m > 59 ||
              (is24Hour ? h > 23 : h < 1 || h > 12)
            )
              setDraft(value);
            else select(asHour(h), m, event.nativeEvent);
          }}
        />
        {!is24Hour && (
          <select
            aria-label={label + ' period'}
            disabled={disabled}
            value={pm ? 'PM' : 'AM'}
            onChange={(event) => {
              setPeriod(event.currentTarget.value);
              if (time)
                select(
                  (hour % 12) + (event.currentTarget.value === 'PM' ? 12 : 0),
                  minute,
                  event.nativeEvent
                );
            }}
          >
            <option>AM</option>
            <option>PM</option>
          </select>
        )}
        {dial && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMinutes(!minutes)}
          >
            {minutes ? 'Hours' : 'Minutes'}
          </button>
        )}
      </div>
      {dial && (
        <div
          className="a2ui-foundation-dial"
          role="group"
          aria-label={label + (minutes ? ' minutes' : ' hours')}
        >
          {Array.from({ length: is24Hour && !minutes ? 24 : 12 }, (_, i) => {
            const value = minutes ? i * 5 : is24Hour ? i : i || 12;
            const active =
              !!time && (minutes ? minute === value : displayHour === value);
            const style = {
              '--angle': (i % 12) * 30 + 'deg',
              '--radius': i >= 12 ? '24cqi' : '40cqi',
            } as CSSProperties;
            return (
              <button
                type="button"
                key={i}
                disabled={disabled}
                aria-pressed={active}
                style={style}
                onClick={(event) => {
                  if (minutes) select(hour || 0, value, event.nativeEvent);
                  else select(asHour(value), minute || 0, event.nativeEvent);
                  setMinutes(!minutes);
                }}
              >
                {pad(value)}
              </button>
            );
          })}
        </div>
      )}
      {feedback}
    </div>
  );
}
