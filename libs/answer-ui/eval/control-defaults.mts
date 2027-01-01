import type { AnswerUiControl } from '../src/settings.js';

type InitialSetting =
  | AnswerUiControl
  | { label: string; allowed: readonly AnswerUiControl['value'][] };

/** Check the first rendered frame before exercising any inputs. The fixture
 * may allow several starting values only for newly introduced controls.
 * The caller checks control kinds, ranges and behavior separately. */
export function scoreControlDefaults(
  previous: readonly AnswerUiControl[],
  added: readonly InitialSetting[],
  rendered: readonly AnswerUiControl[]
) {
  const labels = [...previous, ...added].map((field) => field.label);
  if (
    !labels.length ||
    labels.some((label) => !label.trim()) ||
    new Set(labels).size !== labels.length
  ) {
    throw new Error('Expected distinct nonempty control labels in the fixture');
  }

  function initialValue(label: string) {
    const fields = rendered.filter((field) => field.label === label);
    return fields.length === 1 ? fields[0].value : undefined;
  }

  const preserved = previous.every(
    ({ label, value }) => value !== undefined && value === initialValue(label)
  );
  const defaults = added.every((expected) => {
    const value = initialValue(expected.label);
    if (value === undefined) return false;
    return 'value' in expected
      ? value === expected.value
      : expected.allowed.includes(value);
  });
  return {
    preserved,
    defaults,
    pass: preserved && defaults && rendered.length === labels.length,
  };
}
