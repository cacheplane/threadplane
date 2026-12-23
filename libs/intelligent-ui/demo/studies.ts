// Also used by the live browser checks. No fixture code goes to the model.
export const studies = {
  curve: {
    title: 'Curve editor',
    prompt:
      'Build a seven-day curve editor. First child is a custom Curve component, an SVG 320x150 with one polyline through seven clickable circles labelled Day 1 to Day 7 at x=25+45*i, y=125-value. Use radius 10, signal for selected, ink for others. No SVG text. Pass target into Curve and draw {target && <line x1={10} y1={65} x2={310} y2={65} stroke="muted" />} behind the curve. Start values [30,65,40,80,55,90,45], selected index 2. Second child a custom Controls component with a Level range 0 to 100 step 1 editing the selected value immutably, and a Target checkbox initially true controlling that line. Third child a row with the selected day, sum of all values and Reset button restoring all initial state. Use a separate one-line tag per child.',
    hint: 'Select a point and drag Level to redraw the curve. Turn off Target, then Reset to restore the original week.',
  },
  rhythm: {
    title: 'Rhythm grid',
    prompt:
      'Build a silent step sequencer. Answer state: pads [1,0,1,0,0,1,0,0], running false, current 0. Single effect: if running return clock.every(250, () => setCurrent(i => (i+1)%8)). First child Pads: grid columns={4} with {pads.map((n,i) => <button label={"Step "+(i+1)} pressed={n===1} onPress={() => toggle(i)}>{i+1}</button>)}. Toggle via immutable map. Second child row of buttons Play (becomes Pause) and Clear (pause, zero pads and current). Third child Strip component with SVG 320x70 showing eight equally spaced rectangles, signal if active else tint, and a circle below the current one. Last child text with active step count and current step number. No audio.',
    hint: 'Toggle the numbered pads to compose a pattern. Play moves the marker four steps per second. Clear stops playback and empties the grid.',
  },
  kite: {
    title: 'Kite designer',
    prompt:
      'Build a symmetric kite designer. First child a custom Controls component containing a grid with two integer ranges labelled Span (40..260 initially 160) and Drop (40..160 initially 100) step 1, plus a Guides checkbox initially true. Second child a custom Kite component with an SVG 320x220. Draw two triangular polygons. Ink points={[[160,10],[160-span/2,50],[160,50+drop]]} and signal points={[[160,10],[160+span/2,50],[160,50+drop]]}. No text in Kite. Guides adds exactly two muted lines joining opposite corners. Third child a row showing area = span*(40+drop)/2 as plain digits and a Reset button restoring all defaults. No extra elements at top level.',
    hint: 'Adjust Span and Drop together. Hide the diagonals to see the silhouette. Compare the area readout with the two triangle formulas.',
  },
} as const;
export type Study = keyof typeof studies;
