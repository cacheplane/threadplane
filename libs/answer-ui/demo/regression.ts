// Lazy fixtures for the original compiler and browser regression suite.
import quote from './controls.txt?raw';
import stopwatch from './stopwatch.txt?raw';
import savings from './savings.txt?raw';
import projection from './projection.txt?raw';
import score from './score.txt?raw';
import stepper from './stepper.txt?raw';
import bars from './bars.txt?raw';
import bounce from './bounce.txt?raw';
import recordedStepper from './openai-stepper.txt?raw';
import recordedBars from './openai-bars.txt?raw';
import recordedBounce from './openai-bounce.txt?raw';
import recordedCurve from './openai-curve.txt?raw';
import recordedRhythm from './openai-rhythm.txt?raw';
import recordedKite from './openai-kite.txt?raw';
import { studies, type Study } from './studies';
import { direct, type Direct } from './direct';
import pad from './openai-pad.txt?raw';
import trim from './openai-trim.txt?raw';
import triangle from './openai-triangle.txt?raw';

const recordings = { ...studies, ...direct };
function savedExample(name: Study | Direct, source: string) {
  const { prompt, hint } = recordings[name];
  return {
    source,
    recording: source,
    prompt,
    hint: 'Saved OpenAI response · ' + hint,
  };
}
export const jsxExamples = {
  pad: savedExample('pad', pad),
  trim: savedExample('trim', trim),
  triangle: savedExample('triangle', triangle),
  curve: savedExample('curve', recordedCurve),
  rhythm: savedExample('rhythm', recordedRhythm),
  kite: savedExample('kite', recordedKite),
  stepper: {
    source: stepper,
    recording: recordedStepper,
    hint: 'Add seats. At five seats, the model’s Stepper triggers a 20% team discount. Try editing its limits in the source.',
    prompt:
      'Build a team seat quote with a Stepper component first. Three seats initially, minimum 1, maximum 12. In a single row show the current seat count between buttons with accessible labels "Remove seat" and "Add seat". $24 per seat, 20% off at five or more. Show the total with two decimals.',
  },
  bars: {
    source: bars,
    recording: recordedBars,
    hint: 'Click a bar or focus it and press Enter. The chart is made from rectangles, labels and a line. Edit the values array to change its shape.',
    prompt:
      'Build a clickable bar chart for daily trips using a Bars component first. Mon 72, Tue 116, Wed 94, Thu 132, Fri 82. Select Wednesday first and show the selected day and count below the chart. Map the counts to five rectangles in weekday order with height={n} and y={150 - n}. No scaling. Use signal for the selected bar and ink for the others.',
  },
  bounce: {
    source: bounce,
    recording: recordedBounce,
    hint: 'Launch the ball and pause at any point. Inspect the formula and SVG updates. Hide the preview to suspend time.',
    prompt:
      'Build an elastic ball simulation with a Flight component using an SVG circle. First render a row with a Launch/Pause toggle and a Reset button, then Flight, then height in meters. Start paused. Use only running and tick state. Advance tick every 50 ms. Derive height from the time in each two-second bounce using h = 4.9 * t * (2 - t) meters, where t is seconds since the last bounce. Display two decimals followed by m. Use function reset() { setRunning(false); setTick(0) } for Reset.',
  },
};

export function mountFixtures(
  loadExample: (source: string, hint: string) => void,
  stream: (fixture: string) => Promise<void>
) {
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const area = $('examples');
  area.innerHTML = `<button id="fixture" title="Load the local stopwatch">
              Stopwatch</button
            ><button id="savings" title="Load a saved OpenAI response">
              Savings</button
            ><button id="projection">Projection</button>
            <button id="score">Scoreboard</button>
            <button id="early">Early controls</button>
            <div class="jsx-group">
              <span>JSX</span>
              <button id="stepper">Stepper</button>
              <button id="bars">Interactive bars</button>
              <button id="bounce">Bounce</button>
            </div>
            <div class="jsx-group" id="studies"><span>OpenAI</span></div>
            <div class="jsx-group" id="direct"><span>Drag</span></div>`;
  for (const [id, study] of Object.entries(recordings)) {
    const button = document.createElement('button');
    button.id = id;
    button.textContent = study.title;
    $(Object.hasOwn(direct, id) ? 'direct' : 'studies').append(button);
  }

  $('fixture').onclick = () =>
    loadExample(
      stopwatch,
      'Start the stopwatch and record a lap. Only elapsed time changes each tick. Hide the preview for a second, then show it to restore the laps and resume ticking.'
    );
  $('early').onclick = () => {
    void stream(quote);
  };
  $('savings').onclick = () =>
    loadExample(
      savings,
      'This saved OpenAI response runs locally. Change Deposit, then press Add. The handler reads the new amount even though the button stayed unchanged.'
    );
  $('projection').onclick = () =>
    loadExample(
      projection,
      'Drag Monthly deposit with the switch off. Both formulas skip the edit. Switch on future deposits and drag again to see the forecast and chart follow the slider.'
    );
  $('score').onclick = () =>
    loadExample(
      score,
      'Give Home two points. Both scoring buttons check the point limit again, but their output stays the same. Compare the evaluated components with the changed output. Try Undo after hiding and restoring the answer.'
    );
}
