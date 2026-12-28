function block(lead: string, source: string) {
  return (lead ? lead + '\n\n' : '') + '```answer-ui-v1\n' + source + '\n```';
}

export const science: Record<string, string[]> = {
  'science-solar-walk': [
    block(
      'Tape Earth **1.00 m from the Sun** for a 30 m walk, or **0.80 m** for 24 m. The marks compare average orbital distances. Measure each one from the Sun so rounding errors don’t add up.',
      `function Answer() {
  const [length, setLength] = useState(30)
  const planets = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"]
  const au = [0.39, 0.72, 1, 1.52, 5.2, 9.58, 19.2, 30.05]
  const metres = au.map(radius => radius / 30.05 * length)
  const ticks = planets.map((name, i) => [Number(metres[i].toFixed(2)), name])
  const rows = planets.map((name, i) => [
    name,
    metres[i].toFixed(2),
    (metres[i] - (i === 0 ? 0 : metres[i - 1])).toFixed(2)
  ])
  return (
    <stack>
      <input type="number" label="Hallway length (m)" min={1} max={30} step={0.1}
        value={length} onChange={setLength} />
      <numberline label="Sun to Neptune" min={0} max={length} unit="m" ticks={ticks} />
      <table label="Tape marks in metres" columns={["Planet", "From Sun", "Gap"]} rows={rows} strong={1} />
      <text size="small">{"On a " + length + " m walk, Earth is " + metres[2].toFixed(2) + " m from the Sun. Each gap starts at the previous mark. The first starts at the Sun."}</text>
    </stack>
  )
}`
    ),
    block(
      'Earth would be just **0.068 mm across** on the 24 m walk. A 1 cm sticker is about **147 times** that size. You can use it if the sign explains that the planets are enlarged.',
      `function Answer() {
  const [sticker, setSticker] = useState(10)
  const earth = 24000 * 12742 / 4495000000
  const factor = sticker / earth
  return (
    <stack>
      <metric label="Earth’s diameter on the 24 m walk" value={earth.toFixed(3) + " mm"} />
      <input type="number" label="Sticker diameter (mm)" min={1} max={50} step={1}
        value={sticker} onChange={setSticker} />
      <facts rows={[
        ["Sticker enlargement", Math.round(factor * 10) / 10 + "×"],
        ["Sun to Neptune at sticker scale", (24 * factor / 1000).toFixed(2) + " km"]
      ]} />
    </stack>
  )
}`
    ),
    'Distances are to scale. We made the planet stickers extra big.',
  ],

  'science-cloud-cover': [
    block(
      'Clouds covered **37.5%** of the sky in the morning and **75%** at lunch. The covered area doubled, up **3/8 of the sky** or **37.5 percentage points**.',
      `function Answer() {
  return (
    <stack>
      <strip label="Shaded pieces show cloud cover" fractions={[["Morning", 3, 8], ["Lunch", 6, 8]]} />
      <facts rows={[
        ["Morning · 3/8", "37.5% cloudy · 62.5% clear"],
        ["Lunch · 6/8", "75% cloudy · 25% clear"]
      ]} />
      <text size="small">The clouds could be scattered anywhere. These counts tell us nothing about their thickness.</text>
    </stack>
  )
}`
    ),
    block(
      '',
      `function Answer() {
  const [lunch, setLunch] = useState(6)
  const change = (lunch - 3) * 12.5
  const sign = change > 0 ? "+" : change < 0 ? "−" : ""
  return (
    <stack>
      <strip label="Cloud cover" fractions={[["Morning", 3, 8], ["Lunch", lunch, 8]]} />
      <row>
        <input type="number" label="Lunch (eighths)" min={0} max={8} step={1}
          value={lunch} onChange={setLunch} />
        <metric label="Change from morning" value={sign + Math.abs(change)} detail="percentage points" />
      </row>
    </stack>
  )
}`
    ),
    'No, 8/8 means clouds covered the whole sky, and it can stay dry even then.',
  ],

  'science-repeatability': [
    block(
      'In these trials **B has the more accurate mean**. It matches 50.0 g. **A is more precise** because its readings cluster within 0.2 g of each other. Three readings each are too few to judge how the scales perform overall.',
      `function Answer() {
  const a = [51, 51.1, 50.9]
  const b = [49.5, 50, 50.5]
  const ticks = values => values.map((v, i) => [v, "Reading " + (i + 1)])
  const row = (name, values) => {
    const mean = (values[0] + values[1] + values[2]) / 3
    const error = mean - 50
    const range = Math.max(...values) - Math.min(...values)
    return [name, mean.toFixed(1), (error > 0 ? "+" : "") + error.toFixed(1), range.toFixed(1)]
  }
  return (
    <stack>
      <numberline label="Scale A · reference" min={49.3} max={51.3} unit="g" step={0.1}
        mark={50} ticks={ticks(a)} />
      <numberline label="Scale B · reference" min={49.3} max={51.3} unit="g" step={0.1}
        mark={50} ticks={ticks(b)} />
      <table label="Measurements in grams" columns={["Scale", "Mean", "Error", "Range"]}
        rows={[row("A", a), row("B", b)]} />
      <text size="small">Error is the mean minus 50.0 g. Range is the highest reading minus the lowest.</text>
    </stack>
  )
}`
    ),
    block(
      'If A always reads **1.0 g high**, subtracting 1.0 g shifts all three dots left together. The mean falls from 51.0 g to **50.0 g** and the range stays at **0.2 g**.',
      `function Answer() {
  const [correction, setCorrection] = useState(1)
  const tenths = Math.round(correction * 10)
  const ticks = shift => [510, 511, 509].map((v, i) => [(v - shift) / 10, "Reading " + (i + 1)])
  const mean = (510 - tenths) / 10
  return (
    <stack>
      <input type="range" label="Subtract from each reading" min={0} max={1.5} step={0.1}
        value={correction} display={correction.toFixed(1) + " g"} onChange={setCorrection} />
      <numberline label="Before · reference" min={49.3} max={51.3} unit="g" step={0.1}
        mark={50} ticks={ticks(0)} />
      <numberline label="After · reference" min={49.3} max={51.3} unit="g" step={0.1}
        mark={50} ticks={ticks(tenths)} />
      <metric label="Adjusted mean" value={mean.toFixed(1) + " g"} detail="Range stays at 0.2 g" />
    </stack>
  )
}`
    ),
    '**Accuracy** is how close you get to the true value, and **precision** is how close repeated readings are to each other under the same conditions.',
  ],

  'science-straw-refraction': [
    block(
      'The straw is straight. Light from its underwater tip **bends away from the normal** as it enters the air. The normal is a line perpendicular to the surface. Your eye traces the rays back in straight lines, so the tip looks higher and the straw appears bent.',
      // Snell’s law with water index 4/3 and air index 1 gives the horizontal
      // run per unit rise in air. The two rays leave the surface 22 units apart.
      `function Answer() {
  const slope = dx => 4 * dx / Math.sqrt(9 * 144 * 144 - 7 * dx * dx)
  const apparentDepth = 22 / (slope(30) - slope(8))
  const tipX = 170 - slope(8) * apparentDepth
  const tipY = 92 + apparentDepth
  return (
    <stack>
      <svg width={330} height={258} label="Two rays from the real tip bend towards the eye. Their dashed extensions meet higher, at the apparent tip.">
        <rect x={4} y={92} width={322} height={162} fill="tint" />
        <line x1={4} y1={92} x2={326} y2={92} stroke="muted" />
        <text x={14} y={79} anchor="start">Air</text>
        <text x={14} y={114} anchor="start">Water</text>
        <line x1={53} y1={18} x2={162} y2={236} stroke="ink" strokeWidth={6} cap="round" />
        <line x1={90} y1={92} x2={tipX} y2={tipY} stroke="muted" strokeWidth={3} dash />
        <path d="M 158 30 Q 192 2 226 30 Q 192 58 158 30 Z" stroke="ink" fill="paper" strokeWidth={2} />
        <circle cx={192} cy={30} r={12} fill="ink" />
        <circle cx={188} cy={26} r={3} fill="paper" />
        <text x={236} y={35} anchor="start">Eye</text>
        <line x1={192} y1={49} x2={192} y2={146} stroke="muted" dash={3} />
        <text x={202} y={122} anchor="start" size="small">Normal</text>
        {[8, 30].map(dx =>
          <g>
            <line x1={162} y1={236} x2={162 + dx} y2={92} stroke="signal" strokeWidth={2} arrow />
            <line x1={162 + dx} y1={92} x2={162 + dx + 59 * slope(dx)} y2={33} stroke="signal" strokeWidth={2} arrow />
            <line x1={162 + dx} y1={92} x2={tipX} y2={tipY} stroke="signal" strokeWidth={2} dash={3} />
          </g>
        )}
        <circle cx={tipX} cy={tipY} r={5} fill="paper" stroke="ink" strokeWidth={2} />
        <text x={184} y={tipY + 5} anchor="start">Apparent tip</text>
        <circle cx={162} cy={236} r={5} fill="ink" />
        <text x={184} y={241} anchor="start">Real tip</text>
      </svg>
      <note>Here the water is flat and you’re looking almost straight down. The eye is enlarged so you can follow both rays.</note>
    </stack>
  )
}`
    ),
    block(
      'The tip looks about **9 cm deep**, or **3 cm higher** than it really is. Looking almost straight down, multiply the real depth by the ratio of the refractive indices of air and water, about 1 ÷ (4/3) = 3/4. This shortcut breaks down at steep angles from the vertical.',
      `function Answer() {
  const [depth, setDepth] = useState(12)
  const apparent = 3 * depth / 4
  const y = d => 40 + 5 * d
  return (
    <stack>
      <input type="range" label="Real depth" min={0} max={30} step={1}
        value={depth} display={depth + " cm"} onChange={setDepth} />
      <svg width={320} height={212} label={"Depth below the surface in cm. Real tip " + depth + ", apparent tip " + apparent + "."}>
        <rect x={45} y={40} width={270} height={160} fill="tint" />
        <text x={48} y={20} anchor="start">Water surface</text>
        <line x1={45} y1={40} x2={315} y2={40} stroke="ink" />
        <line x1={45} y1={40} x2={45} y2={190} stroke="ink" />
        {[0, 10, 20, 30].map(d =>
          <g>
            <line x1={39} y1={y(d)} x2={52} y2={y(d)} stroke="ink" />
            <text x={33} y={y(d) + 5} anchor="end" size="small">{d}</text>
          </g>
        )}
        <text x={33} y={20} anchor="end" size="small">cm</text>
        <line x1={178} y1={40} x2={178} y2={190} stroke="muted" dash />
        <circle cx={178} cy={y(apparent)} r={7} fill="paper" stroke="signal" strokeWidth={2} />
        <circle cx={178} cy={y(depth)} r={4} fill="ink" />
        <text x={164} y={Math.max(59, y(apparent) + 5)} anchor="end">Apparent</text>
        <text x={192} y={Math.max(59, y(depth) + 5)} anchor="start">Real</text>
      </svg>
      <metric label="Apparent depth" value={apparent + " cm"}
        detail={depth === 0 ? "Both tips meet at the surface" : depth - apparent + " cm shallower"} />
    </stack>
  )
}`
    ),
    'No, the straw would look straight because the light travels through air all the way to your eye.',
  ],

  'science-station-walk': [
    block(
      'Your **average velocity was 0 m/s** because you ended where you started. Assuming you walked steadily between readings and paused from 4 to 7 seconds, you covered 8 m out and 8 m back. Your **average speed** was 16 m ÷ 11 s, about **1.45 m/s**.',
      `function Answer() {
  const [time, setTime] = useState(11)
  const position = time <= 4 ? 2 * time : time <= 7 ? 8 : 8 - 2 * (time - 7)
  const distance = time <= 7 ? position : 16 - position
  return (
    <stack>
      <plot label="Slide through the walk" x="Time (s)" y="Position (m)"
        xMin={0} xMax={11} yMin={0} yMax={10} xTicks={[0, 4, 7, 11]} yTicks={[0, 4, 8]}
        lines={[["Position", [[0, 0], [4, 8], [7, 8], [11, 0]], "signal"]]}
        dots={[["Pause", 5.5, 8, "ink"]]} mark={time} step={1} onMark={setTime} />
      <numberline label={"On the path at " + time + " s"} min={0} max={8} unit="m"
        ticks={[[0, "Start"], [8, "Turn"]]} mark={position} />
      <row>
        <metric label="Displacement" value={position + " m"} />
        <metric label="Distance walked" value={distance + " m"} />
      </row>
    </stack>
  )
}`
    ),
    block(
      'Coming back, your position drops 8 m in 4 s. That gives a slope of **−2 m/s**, so the velocity graph stays flat below zero. The minus sign tells you which way you’re walking.',
      `function Answer() {
  const [time, setTime] = useState(9)
  const position = time <= 4 ? 2 * time : time <= 7 ? 8 : 8 - 2 * (time - 7)
  const corner = time === 4 || time === 7
  const velocity = time < 4 ? 2 : time < 7 ? 0 : -2
  const cursor = [["Time", "x", time, "muted"]]
  const ticks = [0, 4, 7, 11]
  return (
    <stack>
      <input type="range" label="Elapsed time" min={0} max={11} step={1}
        value={time} display={time + " s"} onChange={setTime} />
      <plot label="Position" x="Time (s)" y="Position (m)" xMin={0} xMax={11} xTicks={ticks}
        yMin={0} yMax={10} yTicks={[0, 4, 8]} rules={cursor}
        lines={[["Position", [[0, 0], [4, 8], [7, 8], [11, 0]], "signal"]]}
        dots={[[position + " m", time, position, "ink"]]} />
      <plot label="Velocity" x="Time (s)" y="Velocity (m/s)" xMin={0} xMax={11} xTicks={ticks}
        yMin={-3} yMax={3} yTicks={[-2, 0, 2]} rules={cursor}
        lines={[
          ["Out", [[0, 2], [4, 2]], "signal"],
          ["Pause", [[4, 0], [7, 0]], "signal"],
          ["Back", [[7, -2], [11, -2]], "signal"]
        ]}
        dots={corner ? [] : [["Now", time, velocity, "ink"]]} />
      <metric label={"Velocity at " + time + " s"}
        value={corner ? "Undefined" : velocity === 2 ? "+2 m/s" : velocity === 0 ? "0 m/s" : "−2 m/s"} />
      <text size="small">At 4 s and 7 s the position graph has a sharp corner. There’s no single slope at either instant in this model.</text>
    </stack>
  )
}`
    ),
    'Leaving out the 3-second stop gives 16 m ÷ 8 s = **2 m/s**.',
    block(
      'You finish at **−8 m**, eight metres past the start. The line crosses zero at 11 s and keeps the same slope. Over all 15 s, including the pause, your average velocity is −8/15 m/s (about **−0.53 m/s**) and your average speed is 24 m ÷ 15 s = **1.6 m/s**.',
      `function Answer() {
  const [time, setTime] = useState(15)
  const position = time <= 4 ? 2 * time : time <= 7 ? 8 : 8 - 2 * (time - 7)
  const distance = time <= 7 ? position : 16 - position
  const signed = n => (n < 0 ? "−" : "") + Math.abs(n)
  const average = n => time === 0 ? "Undefined" : signed(Number((n / time).toFixed(2))) + " m/s"
  return (
    <stack>
      <plot label="Walk past the start" x="Time (s)" y="Position (m)"
        xMin={0} xMax={15} yMin={-8} yMax={8} xTicks={[0, 4, 7, 11, 15]} yTicks={[-8, -4, 0, 4, 8]}
        lines={[["Position", [[0, 0], [4, 8], [7, 8], [11, 0], [15, -8]], "signal"]]}
        dots={[["Start crossed", 11, 0, "ink"]]} mark={time} step={1} onMark={setTime} />
      <facts label={"From the start to " + time + " s"} rows={[
        ["Distance walked", distance + " m"],
        ["Displacement", signed(position) + " m"],
        ["Average velocity", average(position)],
        ["Average speed", average(distance)]
      ]} />
    </stack>
  )
}`
    ),
  ],
};
