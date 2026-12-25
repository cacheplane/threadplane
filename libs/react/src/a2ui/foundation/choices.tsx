import { useId } from 'react';
import { foundationShape, safeMediaUrl } from '@threadplane/a2ui/foundation';
import {
  accent,
  accessible,
  container,
  entries,
  Glyph,
  text,
  update,
  useFeedback,
  type ViewProps,
  type Properties,
} from './shared.js';

export function Button({ node }: ViewProps) {
  const { props } = node;
  const iconOnly = node.type === 'IconButton';
  const icon = props[iconOnly ? 'icon' : 'leadingIcon'];
  const label = text(props['labelText']);
  const tooltip = text(props['tooltip']);
  const toggle =
    typeof props['selected'] === 'boolean' || node.canEdit('selected');
  const { attributes, feedback } = useFeedback(node);
  return (
    <>
      <button
        className="a2ui-foundation-button"
        type="button"
        data-variant={
          text(props['variant']) || (iconOnly ? 'standard' : 'filled')
        }
        data-size={text(props['size']) || 'medium'}
        data-width={iconOnly ? text(props['width']) || 'default' : undefined}
        style={{
          ...accent(props['color']),
          borderRadius: foundationShape(props['containerShape']),
        }}
        {...accessible(
          node,
          label ||
            tooltip ||
            text(icon)
              .replace(/^(sys-icon-|custom:)/, '')
              .replaceAll('-', ' ') ||
            'Button'
        )}
        {...attributes}
        title={tooltip || undefined}
        aria-pressed={toggle ? !!props['selected'] : undefined}
        disabled={
          !!props['disabled'] || (node.disabled && !node.canEdit('selected'))
        }
        onClick={(event) => {
          if (node.canEdit('selected'))
            node.write('selected', !props['selected']);
          if (node.hasAction()) void node.press(event.nativeEvent);
        }}
      >
        <Glyph icon={icon} />
        {label}
        {tooltip && (
          <span className="a2ui-foundation-tooltip" aria-hidden="true">
            {tooltip}
          </span>
        )}
      </button>
      {feedback}
    </>
  );
}

export function ButtonGroup({ node, renderSlot }: ViewProps) {
  return (
    <div
      className="a2ui-foundation-group"
      role="group"
      {...accessible(node)}
      data-variant={text(node.props['variant']) || 'standard'}
      data-size={text(node.props['size']) || 'medium'}
    >
      {renderSlot('children')}
    </div>
  );
}

export function Checkbox({ node }: ViewProps) {
  const { props } = node;
  const isSwitch = node.type === 'Switch';
  const { attributes, feedback } = useFeedback(node);
  return (
    <div style={accent(props['selectionColor'])}>
      <label className="a2ui-foundation-check">
        <span data-switch={isSwitch}>
          <input
            type="checkbox"
            role={isSwitch ? 'switch' : undefined}
            ref={(input) => {
              if (input) input.indeterminate = !!props['indeterminate'];
            }}
            checked={!!props['checked']}
            disabled={!node.canEdit('checked')}
            {...accessible(node, text(props['label']) || node.type)}
            {...attributes}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              if (node.canEdit('indeterminate'))
                node.writeFields({ checked, indeterminate: false });
              else node.write('checked', checked);
              if (node.hasAction()) void node.press(event.nativeEvent);
            }}
          />
          {isSwitch && (
            <span>
              <Glyph icon={props['icon']} />
            </span>
          )}
        </span>
        {text(props['label'])}
      </label>
      {feedback}
    </div>
  );
}

export function RadioButton({ node }: ViewProps) {
  const name = useId();
  const { props } = node;
  const options = entries(props['options']);
  const active = Math.max(
    0,
    options.findIndex((option) => option['value'] === props['value'])
  );
  const { attributes, feedback } = useFeedback(node);
  return (
    <fieldset
      role="radiogroup"
      className="a2ui-foundation-radio"
      style={accent(props['selectionColor'])}
      {...accessible(node, text(props['label']) || 'Options')}
      {...attributes}
      disabled={!node.canEdit('value')}
    >
      {text(props['label']) && <legend>{text(props['label'])}</legend>}
      {!options.length && <small>No options</small>}
      {options.map((option, index) => {
        const value = text(option['value']);
        return (
          <label key={value} className="a2ui-foundation-check">
            <input
              type="radio"
              name={name}
              value={value}
              tabIndex={index === active ? 0 : -1}
              checked={props['value'] === value}
              onKeyDown={(event) => {
                if (
                  event.defaultPrevented ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  !node.canEdit('value')
                )
                  return;
                // WebKit does not consistently wrap native groups at the ends.
                const count = options.length;
                let next: number;
                switch (event.key) {
                  case 'ArrowLeft':
                  case 'ArrowUp':
                    next = (index + count - 1) % count;
                    break;
                  case 'ArrowRight':
                  case 'ArrowDown':
                    next = (index + 1) % count;
                    break;
                  case 'Home':
                    next = 0;
                    break;
                  case 'End':
                    next = count - 1;
                    break;
                  default:
                    return;
                }
                event.preventDefault();
                const target = event.currentTarget
                  .closest('fieldset')
                  ?.elements.item(next);
                if (target instanceof HTMLInputElement) {
                  target.focus();
                  if (!target.checked) target.click();
                }
              }}
              onChange={(event) =>
                update(node, 'value', value, event.nativeEvent)
              }
            />
            {text(option['label'])}
          </label>
        );
      })}
      {feedback}
    </fieldset>
  );
}

function values(props: Properties): string[] {
  const selected = props['selectedValues'];
  return Array.isArray(selected)
    ? selected.filter((item) => typeof item === 'string')
    : [];
}

export function OptionSelector({ node }: ViewProps) {
  const { props } = node;
  const options = entries(props['options']);
  const selected = values(props);
  const multiple = !!props['multiSelect'];
  const id = useId();
  const { attributes, feedback } = useFeedback(node);
  const placeholder = options.length
    ? text(props['placeholder']) || 'Select an option'
    : 'No options';
  const empty = options.every((option) => option['value'] !== selected[0]);
  return (
    <div
      className="a2ui-foundation-field"
      style={accent(props['selectionColor'])}
    >
      <label htmlFor={id}>{text(props['label'])}</label>
      <select
        id={id}
        multiple={multiple}
        value={multiple ? selected : empty ? id : selected[0]}
        disabled={!node.canEdit('selectedValues') || !options.length}
        {...accessible(node, text(props['label']) || placeholder)}
        {...attributes}
        onChange={(event) =>
          update(
            node,
            'selectedValues',
            Array.from(
              event.currentTarget.selectedOptions,
              (option) => option.value
            ),
            event.nativeEvent
          )
        }
      >
        {(!multiple || !options.length) && (
          <option value={id} disabled>
            {placeholder}
          </option>
        )}
        {options.map((option) => (
          <option key={text(option['value'])} value={text(option['value'])}>
            {text(option['label'])}
          </option>
        ))}
      </select>
      {feedback}
    </div>
  );
}

export function SegmentedButton({ node }: ViewProps) {
  const { props } = node;
  const selected = values(props);
  const { attributes, feedback } = useFeedback(node);
  return (
    <>
      <div
        role="group"
        className="a2ui-foundation-group"
        data-variant="connected"
        style={accent(props['selectionColor'])}
        {...accessible(node, 'Segments')}
        {...attributes}
      >
        {entries(props['options']).map((option) => {
          const value = text(option['value']);
          const active = selected.includes(value);
          return (
            <button
              type="button"
              className="a2ui-foundation-button"
              data-variant="outlined"
              key={value}
              aria-pressed={active}
              aria-label={
                text(option['labelText']) || text(option['tooltip']) || value
              }
              title={text(option['tooltip']) || undefined}
              disabled={!node.canEdit('selectedValues') && !node.hasAction()}
              onClick={(event) => {
                if (node.canEdit('selectedValues'))
                  node.write(
                    'selectedValues',
                    !props['multiSelect']
                      ? [value]
                      : active
                      ? selected.filter((item) => item !== value)
                      : [...selected, value]
                  );
                if (node.hasAction()) void node.press(event.nativeEvent);
              }}
            >
              <Glyph icon={active ? 'sys-icon-check' : option['icon']} />
              {text(option['labelText']) || (!option['icon'] ? value : null)}
            </button>
          );
        })}
      </div>
      {feedback}
    </>
  );
}

export function Chips({ node }: ViewProps) {
  const { props } = node;
  const variant = text(props['variant']) || 'filter-single';
  const options = entries(props['options']);
  const single = variant === 'filter-single';
  const { attributes, feedback } = useFeedback(node);
  return (
    <>
      <div
        role="group"
        className="a2ui-foundation-group"
        data-variant={variant}
        {...accessible(node, 'Chips')}
        {...attributes}
        style={accent(props['selectionColor'])}
      >
        {options.map((option, index) => {
          const field = 'options.' + index + '.selected';
          const value = text(option['value'] ?? option['label']);
          const selected =
            single && typeof props['value'] === 'string'
              ? props['value'] === value
              : !!option['selected'];
          const selectable =
            single || variant === 'filter-multiple' || node.canEdit(field);
          const writable =
            node.canEdit(field) || (single && node.canEdit('value'));
          return (
            <button
              key={index}
              type="button"
              className="a2ui-foundation-button"
              data-variant="outlined"
              data-size="small"
              style={{ borderRadius: foundationShape(props['containerShape']) }}
              disabled={
                !!option['disabled'] ||
                (!writable && !node.hasAction('options', index))
              }
              aria-pressed={selectable ? selected : undefined}
              onClick={(event) => {
                const patch: Record<string, string | boolean> = {};
                if (single && node.canEdit('value')) patch['value'] = value;
                if (single && writable)
                  options.forEach((_, i) => {
                    const key = 'options.' + i + '.selected';
                    if (node.canEdit(key)) patch[key] = i === index;
                  });
                else if (node.canEdit(field)) patch[field] = !selected;
                if (Object.keys(patch).length) node.writeFields(patch);
                if (node.hasAction('options', index))
                  void node.press(event.nativeEvent, 'options', index);
              }}
            >
              <Glyph
                icon={
                  selected && selectable ? 'sys-icon-check' : option['icon']
                }
              />
              {text(option['label'])}
              <Glyph
                icon={
                  option['trailingIcon'] ??
                  (variant === 'input' ? 'sys-icon-close' : undefined)
                }
              />
            </button>
          );
        })}
      </div>
      {feedback}
    </>
  );
}

export function List({ node }: ViewProps) {
  const { props } = node;
  return (
    <ul
      className="a2ui-foundation-list"
      {...accessible(node)}
      data-variant={text(props['variant'])}
      data-size={text(props['size'])}
      data-divider={!!props['divider']}
      style={container(props)}
    >
      {entries(props['items']).map((item, index) => {
        const field = 'items.' + index + '.selected';
        const writable = node.canEdit(field);
        const avatar = text(item['leadingAvatar']);
        const avatarUrl =
          avatar.startsWith('sys-icon-') || avatar.startsWith('custom:')
            ? undefined
            : safeMediaUrl(avatar);
        const contents = (
          <>
            {avatarUrl ? (
              <img src={avatarUrl} alt="" width="36" height="36" />
            ) : (
              <Glyph icon={avatar || item['leadingIcon']} />
            )}
            <span>
              {text(item['headline'])}
              {text(item['supportingText']) && (
                <small>{text(item['supportingText'])}</small>
              )}
            </span>
            {text(item['badge']) && (
              <span className="a2ui-foundation-badge">
                {text(item['badge'])}
              </span>
            )}
            {text(item['trailingSupportingText']) && (
              <small>{text(item['trailingSupportingText'])}</small>
            )}
            <Glyph icon={item['trailingIcon']} />
          </>
        );
        const interactive =
          writable || node.hasAction('items', index) || !!item['disabled'];
        return (
          <li key={index} data-selected={!!item['selected']}>
            {interactive ? (
              <button
                type="button"
                disabled={!!item['disabled']}
                aria-pressed={
                  writable || typeof item['selected'] === 'boolean'
                    ? !!item['selected']
                    : undefined
                }
                onClick={(event) => {
                  if (writable) node.write(field, !item['selected']);
                  if (node.hasAction('items', index))
                    void node.press(event.nativeEvent, 'items', index);
                }}
              >
                {contents}
              </button>
            ) : (
              <div>{contents}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
