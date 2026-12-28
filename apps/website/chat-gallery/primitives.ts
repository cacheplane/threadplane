import { answers } from './answer-examples';

function block(jsx: string, state = '') {
  return ['function Answer() {', ...(state ? ['  ' + state] : []), '  return (',
    ...jsx.split('\n').map(line => '    ' + line), '  )', '}'].join('\n');
}

function drawing(label: string, shape: string) {
  return block(`<svg width={240} height={96} label="${label}">
  ${shape}
</svg>`);
}

export const primitives = {
  Data: {
    chart: answers.chart,
    metric: block(`<metric label="Monthly revenue"
  value="$42,800" tone="good"
  detail="Up 12% from April" />`),
    table: block(`<table label="Travel time"
  columns={["Route", "Train", "Car"]}
  rows={[
    ["Porto", "2h 50m", "3h 10m"],
    ["Sintra", "40m", "35m"]
  ]} />`),
  },
  Inputs: {
    input: block(`<input label="Guests" type="number"
  min={1} max={8}
  value={n} onChange={setN} />`, 'const [n, setN] = useState(2)'),
    choice: block(`<choice label="View"
  options={["Day", "Week", "Month"]}
  value={view} onChange={setView} />`, 'const [view, setView] = useState("Week")'),
    'select + option': block(`<select label="Departure"
  value={city} onChange={setCity}>
  <option value="LIS">Lisbon</option>
  <option value="OPO">Porto</option>
</select>`, 'const [city, setCity] = useState("LIS")'),
    button: block(`<button onPress={() => setN(n + 1)}>
  {"Add a seat · " + n}
</button>`, 'const [n, setN] = useState(1)'),
  },
  Layout: {
    grid: block(`<grid columns={2}>
  <box><text>Lisbon</text><text>18°C</text></box>
  <box><text>Porto</text><text>16°C</text></box>
</grid>`),
    stack: block(`<stack>
  <text>Lisbon → Porto</text>
  <text>09:30 – 12:20</text>
  <badge tone="good">Direct</badge>
</stack>`),
    row: block(`<row>
  <text>Flight TP 1926</text>
  <badge tone="good">On time</badge>
</row>`),
    box: block(`<box fill="tint">
  <text>Departure platform</text>
  <metric label="Santa Apolónia" value="4" />
</box>`),
  },
  Content: {
    facts: block(`<facts label="Reservation" rows={[
  ["Hotel", "Casa Azul"],
  ["Check-in", "3 PM"],
  ["Nights", 3]
]} />`),
    details: block(`<details label="Fare conditions">
  <text>Change your ticket up to 24 hours before departure.</text>
</details>`),
    text: block('<text>Meet at the north entrance.</text>'),
    note: block(`<note tone="warn" label="Platform change">
  Take the train from platform 6.
</note>`),
    badge: block('<badge tone="good">Confirmed</badge>'),
  },
  'Code & math': {
    plot: block(`<plot label="Distance" x="Hours" y="km"
  lines={[["Route", [
    [0, 0], [1, 12], [2, 18], [3, 34]
  ], "signal"]]} />`),
    formula: block(`<formula label="Area of a circle"
  value="A = π r^2" />`),
    meter: block(`<meter label="Build cache" kind="dial"
  value={76} max={100} unit="%" />`),
    code: block(`<code label="total.ts" language="ts"
  value="const total = nights * rate" />`),
    tokens: block(`<tokens label="CSS spacing" parts={[
  ["12", "Amount"], ["px", "Unit", "signal"]
]} />`),
  },
  Process: {
    sequence: answers.sequence,
    timeline: block(`<timeline label="Release" spans={[
  ["Build", "09:00", "09:15"],
  ["Test", "09:10", "09:35", "signal"],
  ["Deploy", "09:35", "09:45"]
]} />`),
    steps: block(`<steps label="Checkout"
  items={["Delivery", "Payment", "Review"]}
  mark={step} onMark={setStep} />`, 'const [step, setStep] = useState(1)'),
    player: block(`<player label="Animation" play={900}
  captions={["Start", "Halfway", "Finish"]}
  step={i} onChange={setI} />`, 'const [i, setI] = useState(0)'),
    graph: block(`<graph label="Build dependencies"
  nodes={["Core", "Angular", "React"]}
  edges={[[0, 1], [0, 2]]} />`),
    cells: block(`<cells label="Queue"
  items={["A", "B", "C", null, null]} />`),
  },
  Navigation: {
    compass: answers.compass,
    map: block(`<map label="Trail markers" unit="km"
  places={[
    ["Camp", 0, 0], ["Lake", 45, 3],
    ["Peak", 300, 2]
  ]} />`),
    vectors: block(`<vectors label="Displacement" arrows={[
  ["East", 90, 4], ["North", 0, 3],
  ["Total", 53.13, 5, "signal"]
]} />`),
    runway: block(`<runway label="Runway layout" name="08/26"
  length={3000} unit="m"
  marks={[[1200, "Exit A"], [2400, "Exit B"]]} />`),
  },
  Drawing: {
    'svg + g': drawing('Two points', `<g x={120} y={48} rotate={25}>
    <rect x={-64} y={-12} width={128}
      height={24} rx={12} fill="tint" />
    <circle cx={40} cy={0} r={10} fill="ink" />
  </g>`),
    sector: drawing('Three quarters', `<sector cx={120} cy={48} r={42} inner={28}
    from={0} to={270} fill="signal" />`),
    arc: drawing('Dial', `<arc cx={120} cy={64} r={48} from={270}
    to={90} stroke="ink" strokeWidth={8} />`),
    path: drawing('Curve', `<path d="M20 72 C90 -40 150 132 220 24"
    stroke="signal" strokeWidth={5} />`),
    rect: drawing('Rounded rectangle', `<rect x={60} y={18} width={120} height={60}
    rx={12} fill="ink" />`),
    circle: drawing('Sun', '<circle cx={120} cy={48} r={36} fill="signal" />'),
    ellipse: drawing('Oval', `<ellipse cx={120} cy={48} rx={76} ry={32}
    fill="tint" stroke="ink" />`),
    line: drawing('Slope', `<line x1={34} y1={74} x2={206} y2={22}
    stroke="ink" strokeWidth={4} />`),
    polyline: drawing('Trend', `<polyline stroke="ink" strokeWidth={4}
    points={[[20,70],[90,32],[140,56],[220,12]]} />`),
    polygon: drawing('Triangle', `<polygon fill="signal"
    points={[[120,8],[172,84],[68,84]]} />`),
  },
};
