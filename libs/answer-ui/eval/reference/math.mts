function block(lead: string, source: string) {
  return (lead ? lead + '\n\n' : '') + '```answer-ui-v1\n' + source + '\n```';
}

const mosaic = `    <svg width={240} height={240} label={white + " white tiles around a blue center on a " + side + " by " + side + " square"}>
      <rect x={10} y={10} width={220} height={220} fill="#ffffff" stroke="#60768a" />
      <rect x={10 + unit} y={10 + unit} width={220 - 2 * unit} height={220 - 2 * unit} fill="#498ccd" />
      {[1,2,3,4,5,6,7,8,9].filter(i => i < side).map(i =>
        <g>
          <line x1={10 + i * unit} x2={10 + i * unit} y1={10} y2={230} stroke="#60768a" />
          <line y1={10 + i * unit} y2={10 + i * unit} x1={10} x2={230} stroke="#60768a" />
        </g>
      )}
    </svg>`;

export const math: Record<string, string[]> = {
  'garden-tiles': [
    block(
      'Doubling the side gives you **four times as many tiles**. The white border grows more slowly because it stays one tile thick. It goes from 12 of 16 tiles (75%) to 28 of 64 (43.75%).',
      `function Answer() {
  const [size, setSize] = useState("4 × 4")
  const side = size === "4 × 4" ? 4 : 8
  const unit = 220 / side
  const white = 4 * side - 4
  return <stack>
    <choice label="Mosaic" options={["4 × 4", "8 × 8"]} value={size} onChange={setSize} />
${mosaic}
    <metric label="White tiles / total" value={white + " / " + side * side} />
  </stack>
}`
    ),
    block('', `function Answer() {
  const [side, setSide] = useState(6)
  const unit = 220 / side
  const white = 4 * side - 4
  return <stack>
    <input type="range" label="Tiles across" min={3} max={10} step={1} value={side} onChange={setSide} />
${mosaic}
    <grid columns={2}>
      <metric label="White tiles" value={white} />
      <metric label="Total tiles" value={side * side} />
    </grid>
  </stack>
}`),
    '25',
  ],
  'fraction-quilt': [
    block('', `function Answer() {
  const [blue, setBlue] = useState(0)
  return <stack>
    <strip fractions={[["Top", 3, 4], ["Bottom", blue, 8]]} />
    <input type="number" label="Blue patches on the bottom" min={0} max={8} step={1} value={blue} onChange={setBlue} />
    <text>{blue === 6 ? "The blue lengths match!" : blue < 6 ? "The top has more blue." : "The bottom has more blue."}</text>
  </stack>
}`),
    block(
      'Each bottom patch is half as long as a top patch. Three eighths covers only half the blue length we need. It takes **six eighths** to match three fourths.',
      `function Answer() {
  const [guess, setGuess] = useState("Three")
  return <stack>
    <choice label="Blue patches on the bottom" options={["Three", "Six"]} value={guess} onChange={setGuess} />
    <strip fractions={[["Top", 3, 4], ["Bottom", guess === "Three" ? 3 : 6, 8]]} />
  </stack>
}`
    ),
    '5',
  ],
  'ribbon-kits': [
    block('', `function Answer() {
  const [cm, setCm] = useState(12)
  return <stack>
    <input type="range" label="Length per piece" min={5} max={25} step={1} value={cm} display={cm + " cm"} onChange={setCm} />
    <metric label="Complete kits" value={Math.floor(240 / (3 * cm))} />
  </stack>
}`),
    '15',
    block(
      'Yes. Five kits use 15 pieces. Adding 1 cm to each piece uses the remaining 15 cm exactly.',
      `function Answer() {
  const [cm, setCm] = useState(16)
  const kits = Math.floor(240 / (3 * cm))
  return <stack>
    <input type="range" label="Length per piece" min={5} max={25} step={1} value={cm} display={cm + " cm"} onChange={setCm} />
    <metric label="Complete kits" value={kits} />
    <metric label="Left on the roll" value={(240 - 3 * cm * kits) + " cm"} />
  </stack>
}`
    ),
  ],
  'shelf-width': [
    block('', `function Answer() {
  const [n, setN] = useState(5)
  const width = (96 - (n - 1) * 2) / n
  return <stack>
    <input type="range" label="Openings" min={1} max={12} step={1} value={n} onChange={setN} />
    <metric label="Width per opening" value={width.toFixed(2) + " cm"} />
  </stack>
}`),
    '12',
    block(
      'With six dividers, going from 2 cm to 1 cm frees up 6 cm across the shelf. Each of the seven openings gains about **0.86 cm**.',
      `function Answer() {
  const [d, setD] = useState(2)
  const width = (96 - 6 * d) / 7
  return <stack>
    <input type="range" label="Divider thickness" min={1} max={2} step={0.1} value={d} display={d + " cm"} onChange={setD} />
    <metric label="Width per opening" value={width.toFixed(2) + " cm"} />
  </stack>
}`
    ),
  ],
  'algebra-functions-01': [
    block(
      'The **open circle at −3** leaves −3 out. The **filled circle at 2** includes 2. Shade every point between them.',
      `function Answer() {
  return <numberline label="−3 < x ≤ 2" min={-5} max={4} step={1}
    ticks={[[-3, "Excluded"], 0, [2, "Included"]]} interval={[-3, 2, "(]"]} />
}`
    ),
    block(
      'Slide the point or use the arrow keys to move half a unit at a time. Try landing exactly on each circle.',
      `function Answer() {
  const [x, setX] = useState(0)
  const inside = x > -3 && x <= 2
  const reason = x === -3 ? "The open circle excludes −3." :
    x === 2 ? "The filled circle includes 2." :
    x < -3 ? "This point is left of −3." :
    x > 2 ? "This point is right of 2." : "This point lies between −3 and 2."
  return (
    <stack>
      <numberline label="Test a point" min={-5} max={4} step={0.5}
        ticks={[-3, 0, 2]} interval={[-3, 2, "(]"]} mark={x} onMark={setX} />
      <row>
        <badge tone={inside ? "good" : "warn"}>{inside ? "Inside" : "Outside"}</badge>
        <text>{reason}</text>
      </row>
    </stack>
  )
}`
    ),
    '−2, −1, 0, 1, 2',
  ],

  'geometry-measurement-02': [
    block(
      'It stays **20 cm²**. The sloping sides change length as the top slides, but the height is the straight drop to the base. That drop stays 5 cm all the way across.',
      `function Answer() {
  const [cm, setCm] = useState(4)
  const x = 64 + 26 * cm
  const corner = x + (cm <= 4 ? 12 : -12)
  return (
    <stack>
      <svg width={336} height={184} label={"The top is 5 cm above the 8 cm base. Its height meets the base " + cm + " cm from the left end."}>
        <line x1={64} y1={20} x2={272} y2={20} stroke="muted" dash={4} />
        <polygon points={[[64, 150], [x, 20], [272, 150]]} fill="tint" />
        <line x1={64} y1={150} x2={x} y2={20} stroke="ink" strokeWidth={2} opacity={cm === 0 ? 0 : 1} />
        <line x1={272} y1={150} x2={x} y2={20} stroke="ink" strokeWidth={2} opacity={cm === 8 ? 0 : 1} />
        <line x1={64} y1={150} x2={272} y2={150} stroke="ink" strokeWidth={3} />
        <line x1={x} y1={20} x2={x} y2={150} stroke="info" strokeWidth={3} dash={6} />
        <polyline points={[[x, 138], [corner, 138], [corner, 150]]} stroke="info" strokeWidth={2} />
        <circle cx={x} cy={20} r={5} fill="info" />
        <text x={x + (cm <= 4 ? 30 : -30)} y={104} tone="info" weight="bold">5 cm</text>
        <text x={168} y={173}>8 cm</text>
      </svg>
      <input type="range" label="Top position from the left (cm)" min={0} max={8} step={1} value={cm} onChange={setCm} />
      <formula value="½ × 8 × 5 = 20 cm²" />
    </stack>
  )
}`
    ),
    block(
      'The height now lands **outside the triangle**. Extend the base line 2 cm to the right and drop straight down to it. The drop is still 5 cm, and only the original 8 cm counts as the base.',
      `function Answer() {
  return (
    <stack>
      <svg width={336} height={184} label="The top at (10, 5) drops to (10, 0), 2 cm beyond the end of the 8 cm base.">
        <polygon points={[[20, 150], [280, 20], [228, 150]]} fill="tint" stroke="ink" strokeWidth={2} />
        <line x1={20} y1={150} x2={228} y2={150} stroke="ink" strokeWidth={3} />
        <line x1={228} y1={150} x2={280} y2={150} stroke="muted" strokeWidth={2} dash={4} />
        <line x1={280} y1={20} x2={280} y2={150} stroke="info" strokeWidth={3} dash={6} />
        <polyline points={[[280, 138], [268, 138], [268, 150]]} stroke="info" strokeWidth={2} />
        <circle cx={280} cy={20} r={5} fill="info" />
        <text x={307} y={90} tone="info" weight="bold">5 cm</text>
        <text x={124} y={173}>8 cm</text>
        <text x={254} y={173} tone="muted">2 cm</text>
      </svg>
      <formula value="½ × 8 × 5 = 20 cm²" />
    </stack>
  )
}`
    ),
  ],

  'fractions-ratios-02': [
    block(
      '**2/3 is bigger by 1/24.** Both are past halfway. Switch to twenty-fourths and you’ll see that the two points are just one tick apart.',
      `function Answer() {
  const [labels, setLabels] = useState("Original")
  const same = labels === "Twenty-fourths"
  return (
    <stack>
      <choice label="Labels" options={["Original", "Twenty-fourths"]} value={labels} onChange={setLabels} />
      <numberline label="Gap of 1/24" min={1/2} max={3/4} step={1/24}
        interval={[5/8, 2/3, "[]"]}
        ticks={[[5/8, same ? "15/24" : "5/8"], [2/3, same ? "16/24" : "2/3"]]} />
    </stack>
  )
}`
    ),
    block(
      'Yes. Since **5/8 = 0.625** and **2/3 = 0.666…**, the only values strictly between them in steps of 0.01 are **0.63, 0.64, 0.65 and 0.66**.',
      `function Answer() {
  const [point, setPoint] = useState(0.64)
  const where = point < 5/8 ? "below both fractions" :
    point > 2/3 ? "above both fractions" : "between 5/8 and 2/3"
  return (
    <stack>
      <numberline label="Move by one hundredth" min={0.50} max={0.75} step={0.01}
        ticks={[[5/8, "5/8"], [2/3, "2/3"]]} mark={point} onMark={setPoint} />
      <text weight="bold">{point.toFixed(2) + " is " + where + "."}</text>
    </stack>
  )
}`
    ),
    'Write **2/3 ≈ 0.67** because the 6 repeats forever in 0.666…, so rounding to two decimal places gives a slightly larger number.',
  ],

  'fractions-ratios-03': [
    block(
      'Draw three equal strips. Halves and thirds are different sizes, so count in sixths to get **5/6**. You can rule out 2/5 because it’s smaller than the half you started with.',
      `function Answer() {
  const [sixths, setSixths] = useState(false)
  const half = sixths ? ["One half", 3, 6] : ["One half", 1, 2]
  const third = sixths ? ["One third", 2, 6] : ["One third", 1, 3]
  return (
    <stack>
      <strip fractions={[half, third, ["Together", 5, 6]]} />
      <button onPress={() => setSixths(!sixths)}>{sixths ? "Show halves and thirds" : "Show sixths"}</button>
      <formula value="3/6 + 2/6 = 5/6" />
    </stack>
  )
}`
    ),
    block(
      'The sum is **7/6**, or **1 whole and 1/6**. Start at four sixths and add three more to land one tick past 1.',
      `function Answer() {
  const [step, setStep] = useState(2)
  const point = step === 0 ? 0 : step === 1 ? 4 : 7
  const span = step === 0 ? null : step === 1 ? [0, 4, "[]"] : [6, 7, "[]"]
  return (
    <stack>
      <numberline label="Count in sixths" min={0} max={8} step={1} unit="sixths"
        ticks={[[4, "2/3"], [6, "One whole"], [7, "7/6"]]} mark={point} interval={span} />
      <player label="Follow the jumps" step={step} count={3} onChange={setStep}
        captions={["Start at zero.", "Move 4 sixths to reach 2/3.", "Add 3 sixths. The highlighted part is the extra 1/6."]} />
    </stack>
  )
}`
    ),
  ],

  'data-probability-04': [
    block(
      '',
      `function Answer() {
  const books = [0, 3, 4, 5, 5, 6, 9, 10, 12, 14]
  return (
    <stack>
      <distribution label="Books read per person" kind="histogram" values={books} start={0} width={5} />
      <text size="small">Each bar counts readers. Both 5s go in the 5–9 group, and 10 starts the 10–14 group.</text>
    </stack>
  )
}`
    ),
    block(
      'At width **3**, the five groups contain **1, 4, 1, 2 and 2 readers**. The busiest group is 3–5 books.',
      `function Answer() {
  const books = [0, 3, 4, 5, 5, 6, 9, 10, 12, 14]
  const [width, setWidth] = useState(3)
  return (
    <stack>
      <grid columns={2}>
        <input type="number" label="Bin width in books" min={1} max={5} step={1} value={width} onChange={setWidth} />
        <metric label="Total readers" value={books.length} />
      </grid>
      <distribution label="Books read per person" kind="histogram" values={books} start={0} width={width} />
    </stack>
  )
}`
    ),
  ],
};
