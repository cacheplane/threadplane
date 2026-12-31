import { answerUi, type RangeControl } from '@threadplane/answer-ui/react/chat';

function Stepper(control: RangeControl) {
  const { label, value, display, step, min, max, disabled, change } = control;
  return (
    <div className="seat-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" disabled={disabled || value <= min}
        onClick={() => change(value - step)}>Less</button>
      <output>{display ?? value}</output>
      <button type="button" disabled={disabled || value >= max}
        onClick={() => change(value + step)}>More</button>
    </div>
  );
}

export const answers = answerUi({ components: { range: Stepper } });
