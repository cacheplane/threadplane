import { framesUsage, propTypes, signatures, solidUsage } from './contract';
import { guestRules, localTools } from './profile';
import type { AnswerUiCapability, AnswerUiSemanticIntent, AnswerUiFollowUp } from '../src/settings';

type Tag = keyof typeof signatures;

function props(tags: Tag[]) {
  return tags.map(tag => signatures[tag]).join('\n').replace('tone?:"muted"', 'tone?:Paint');
}

function fragment(description: string, tags: Tag[], guidance = '') {
  const local = tags.filter((tag): tag is keyof typeof localTools => tag in localTools);
  const text = [props(tags), ...local.map(tag => localTools[tag]), guidance].filter(Boolean).join('\n');
  return { description, tags, text };
}

// The order here determines preparation order in every language.
export const fragments = {
  encoding: fragment('Unicode, byte lengths and grapheme boundaries', ['unicode']),
  kinematics: fragment('Position, velocity and signed area', ['motion']),
  execution: fragment('Code, traces, sequences, stacks and counterexamples', ['cells', 'graph', 'sequence', 'tokens', 'traces', 'counterexample', 'frames'],
    `Link player to code. Trace repeated visits and returns with const [line,state]=trace[i] and <code language="js" lines={source} mark={line} notes={[[line,state]]} />. Lines start at 1, indices at 0. ${framesUsage}`),
  records: fragment('Row provenance and distributions', ['lineage', 'distribution'],
    'Give distribution the raw observations. Set histogram start at or below the minimum and choose width for at most 24 left-inclusive bins.'),
  revision: fragment('Text edits and annotated image regions', ['edits', 'regions']),
  quantities: fragment('Equations, balances, fractions and number lines', ['equation', 'balance', 'strip', 'numberline'],
    'Use balance alone for a fixed total with one unknown, even when counts change. For equal shares use strip. Reveal summands and total on a common denominator with a player. On a numberline use mark, step and onMark to move a point.'),
  color: fragment('Hex color calculations', [],
    'For a hex color, format each byte with Math.round(value).toString(16).padStart(2, "0").'),
  geometry: fragment('Sections, solids, vector drawings and draggable shapes', ['slice', 'solid', 'svg', 'g', 'rect', 'circle', 'ellipse', 'sector', 'polygon', 'line', 'polyline', 'arc', 'path'],
    `Drag or use arrows to rotate slice or solid. Home resets. ${solidUsage} Only shapes, text and g go inside svg. Use width 340, height up to 540. Draw to scale, connect controls. Drag moves a circle centre or rect origin.`),
  direction: fragment('Bearings, vectors, maps, compasses and runways', ['vectors', 'map', 'compass', 'runway'],
    'Bearings are degrees clockwise from north. Use vectors for forces or speeds. Host computes sum and components. Use compass for directions and map for positions in one unit of distance. Use runway for distances along a strip.'),
} satisfies Record<AnswerUiCapability, ReturnType<typeof fragment>>;

export const start = `Respond in Markdown. Answer the exact question. Honor literal output limits first. “Just the number” omits units. Judge a named method separately from whether its result is valid. Verify arithmetic, units and assumptions. Use plain text math.
The latest user statement or action wins. A settings note describes control values. Apply later statements over those settings unless the note records a still later move. Without a note retain stated values and make no claim about control positions. Recalculate affected results. Never invent measurements or evidence.`;

export const example = `  const [n, setN] = useState(4)
  return <stack>
    <input type="range" label="Side" min={0} max={10} value={n} display={n + " cm"} onChange={setN} />
    <metric label="Area" value={n*n + " cm²"} />
  </stack>`;

export const core = `These JSX rules apply only inside interactive blocks. Each is a complete file in its own fence.

\`\`\`answer-ui-v1
function Answer() {
${example}
}
\`\`\`

One block per problem, at most four independent blocks. Start each fence in column one outside quotes and lists. No imports, nested fences or types. Keep runnable code for copying in ordinary language fences.
${guestRules}

${propTypes}
Available tags and props. Optional label and controls built in for local tools listed with a dash below. Use only supplied name@revision references.
${props(['row','box','details','input','select','choice','metric','note','badge','facts','table','chart','button','text','meter','plot','timeline','steps','formula','code','player'])}`;

export const componentRules = `Self-close inputs and displays. Put a caption inside buttons. Use strings for choice and select, with 2–5 short options for choice. Range and number step ≥0.001.
Use table for up to 64 rows of 1–8 columns. Preserve quotations. Use a chart for series, plot for relationships and thresholds. Use steps with checked and onChange for a checklist. A player has a zero-based step. Keep thresholds reachable and compare the same inputs. At most 16 states, 32 children, 512 items per child, 128 points per line. Keep prose and starting values in agreement.`;

const vocabulary = {
  goals: ['understand', 'compare', 'explore', 'calculate', 'lookup', 'debug', 'create', 'revise', 'decide'],
  subjects: ['code', 'text-encoding', 'motion', 'data', 'language', 'images', 'quantities', 'time', 'color', 'space', 'navigation', 'general'],
  interaction: ['adjust', 'step', 'choose', 'inspect', 'read', 'unspecified'],
  constraints: ['brief', 'exact', 'copyable', 'no-commentary'],
  followUp: ['explain', 'inspect', 'modify', 'replace'],
} satisfies {
  [K in keyof AnswerUiSemanticIntent]: AnswerUiSemanticIntent[K] extends string
    ? AnswerUiSemanticIntent[K][] : AnswerUiSemanticIntent[K]
} & { followUp: AnswerUiFollowUp[] };

export const agentCatalog = {
  version: 1,
  fence: 'answer-ui-v1',
  compiler: 'threadplane-jsx-1',
  core: [
    start, core,
    'In a block, start at the user’s case. Keep controls in useState. Each control must visibly change a result. ' + componentRules,
    'Choose Markdown, Markdown with a working interactive block, or a block alone according to the latest request. Honor literal output limits. For just a view, return only the block.',
  ].join('\n\n'),
  groups: Object.entries(fragments).map(([id, { description, text }]) => ({ id, description, text })),
  vocabulary,
} as const;

// Accept only the exact technical contract. Metadata from historical policies
// (including their topic patterns and presentation directives) is never portable.
export function validateAgentCatalog(candidate: unknown) {
  if (JSON.stringify(candidate) !== JSON.stringify(agentCatalog)) {
    throw new Error('Incompatible Answer UI agent catalog');
  }
}
