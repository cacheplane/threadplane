import { local } from '../eval/reference/local.mts';
import { compileMessage } from '../src/page-compiler';
import { savedAnswers } from './saved';
import solid from './answer-solid.txt?raw';
import simulation from './answer-simulation.txt?raw';
import frames from './answer-frames.txt?raw';
import comparison from './answer-comparison.txt?raw';
import diagram from './answer-diagram.txt?raw';
import playback from './answer-playback.txt?raw';

const fromReference = (id: string) =>
  local[id][0].split('```answer-ui-v1\n')[1].split('\n```')[0];
export function galleryPrograms(source: string) {
  return compileMessage('```answer-ui-v1\n' + source + '\n```')[0];
}
function example(body: string, state = 'const [i,setI] = useState(0)') {
  return (
    'function Answer() {\n  ' +
    state +
    '\n  return <stack>\n' +
    body.trimEnd() +
    '\n  </stack>\n}'
  );
}

export const gallery = {
  'Pyramid sections': solid,
  'Recursive calls': frames,
  'Spring motion': simulation,
  'Growth models': comparison,
  'Publishing workflow': diagram,
  'Tide cycle': playback,
  'Triangle area': savedAnswers.area.source,
  'Recipe scaling': savedAnswers.pancakes.source,
  'Workshop schedule': example(
    `
    <input label="Workshop title" type="text" value={title} onChange={setTitle} />
    <row>
      <input label="Start time" type="time" value={start} step={15} onChange={setStart} />
      <input label="Minutes per session" type="number" min={15} max={90} step={15} value={duration} onChange={setDuration} />
    </row>
    <input label="Include a 15-minute break" type="checkbox" checked={pause} onChange={setPause} />
    <stack>
      <metric label={title || "Workshop"} value={(2 * duration + (pause ? 15 : 0)) + " min"} detail="Two sessions" />
      <note tone="info">{"The first session starts at " + Math.floor(start / 60) + ":" + (start % 60 < 10 ? "0" : "") + start % 60 + "."}</note>
    </stack>`,
    `const [title,setTitle] = useState("Field recording")
  const [start,setStart] = useState(540)
  const [duration,setDuration] = useState(45)
  const [pause,setPause] = useState(true)`
  ),
  'Reservoir levels': example(
    `
    <chart label="Water in storage" kind="line" unit="ML" labels={["Jan","Feb","Mar","Apr","May"]} series={[["North",north],["South",south]]} mark={i} onMark={setI} />
    <meter label="Combined storage" kind="dial" unit="ML" value={total} max={200} zones={[[80,"warn"],[200,"good"]]} />
    <text>{"In " + ["January","February","March","April","May"][i] + " the reservoirs held " + total / 2 + "% of capacity."}</text>`,
    `const [i,setI] = useState(3)
  const north = [55,61,77,72,62]
  const south = [43,60,62,68,84]
  const total = north[i] + south[i]`
  ),
  'Reading list': example(
    `
    <choice label="View" options={["Week","Month"]} value={view} onChange={setView} />
    <select label="Genre" options={["Fiction","Essays"]} value={genre} onChange={setGenre} />
    <box fill="tint">
      <row><badge tone="good">{genre}</badge><text>{view}</text></row>
      <metric label="Books read" value={(view === "Week" ? 1 : 4) * (genre === "Fiction" ? 2 : 1)} />
    </box>
    <details label="Counting rules"><note>Books are counted on their completion date.</note></details>`,
    'const [view,setView] = useState("Week")\n  const [genre,setGenre] = useState("Fiction")'
  ),
  'Weekly totals': example(`
    <chart kind="bar" label="Walking" unit="km" labels={["Mon","Tue","Wed"]} values={[3,5,4]} mark={i} onMark={setI} />
    <table label="Walking distances" columns={["Day","Distance"]} rows={[["Monday","3 km"],["Tuesday","5 km"],["Wednesday","4 km"]]} mark={i} onMark={setI} />
    <text>{["Monday","Tuesday","Wednesday"][i] + " · " + [3,5,4][i] + " km"}</text>`),
  'Request timing': example(`
    <sequence label="Cache miss" actors={["Browser","Server","Store"]} messages={[["Browser","Server","Read"],["Server","Store","Lookup"],["Store","Server","Result","reply"],["Server","Browser","Page","reply"]]} mark={i} onMark={setI} />
    <steps label="Request" items={["Read","Lookup","Result","Page"]} mark={i} onMark={setI} />`),
  'String indexing': example(`
    <tokens label="Expression" parts={[["word","String"],["[","Start index"],["2","Third letter"],["]","End index"]]} mark={i} onMark={setI} />
    <cells label="word" items="plane" index={true} mark={2} />
    <text>{["The string is plane.","Look up one character.","Index 2 reads a.","The result is a."][i]}</text>`),
  'Fraction scale': example(
    `
    <numberline label="Quarter steps" min={0} max={4} mark={i} step={1} onMark={setI} />
    <strip label="Share" fractions={[["Chosen",i,4],["Remaining",4-i,4]]} />
    <formula label="Decimal" lines={[i + " / 4 = " + (i / 4)]} />`,
    'const [i,setI] = useState(1)'
  ),
  Distribution: example(
    `
    <distribution kind="histogram" label="Page counts" values={[2,3,3,4,5,5,6,6,7,8,9]} width={2} start={2} />
    <distribution kind="box" label="Page counts" values={[2,3,3,4,5,5,6,6,7,8,9]} />`,
    ''
  ),
  Bearings: example(
    `
    <compass label="Directions" needles={[[90,"East"],[30,"Path","signal"]]} gap={true} />
    <vectors label="Displacement" unit="m" arrows={[["East",90,4],["North",0,3]]} sum="Net" />
    <map label="Park" unit="m" places={[["Gate",0,0],["Tree",90,4],["Bench",53,5]]} tracks={[["Walk",["Gate","Tree","Bench"]]]} />`,
    ''
  ),
  'Track lengths': example(
    `
    <runway label="Distance markers" name="A" length={1200} unit="m" spans={[["First half",0,600,"signal"]]} marks={[[900,"900 m"]]} />`,
    ''
  ),
  'Vector shapes': example(
    `
    <svg label="Ellipse, sector and curves" width={320} height={130}>
      <ellipse cx={56} cy={58} rx={40} ry={25} fill="tint" stroke="ink" />
      <sector cx={160} cy={58} r={38} from={0} to={240} fill="signal" />
      <arc cx={160} cy={58} r={45} from={0} to={240} stroke="ink" />
      <path d="M 222 80 Q 258 0 298 80" stroke="ink" />
    </svg>`,
    ''
  ),
  'UTF-8 length': fromReference('text-encoding-01'),
  'Velocity and displacement': fromReference('linked-motion-01'),
  'Retry order': fromReference('retry-order'),
  'List order': fromReference('prefix-order'),
  'Linear equations': fromReference('linear-practice'),
  'Meeting budget': fromReference('event-budget'),
  'Join results': fromReference('sample-tags'),
  'Cube sections': fromReference('cube-slice'),
  'Editorial changes': fromReference('release-edits'),
  'Newsletter regions': fromReference('capture-review'),
};

export const entries = Object.entries(gallery).map(([title, source]) => ({
  title,
  source,
  tags: [...new Set(Array.from(source.matchAll(/<([a-z]+)\b/g), (m) => m[1]))],
}));
