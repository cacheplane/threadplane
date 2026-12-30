/** Scripted planning decisions and replies. This module cannot read the rubric. */
import type { AnswerUiCapability } from '../server/agent-catalog';

export interface Script {
  plan?: AnswerUiCapability[];
  tool?: AnswerUiCapability;
  defaults?: AnswerUiCapability[];
  text: string;
}

function slider(
  prose: string, label: string, start: number, max: number,
  metric: string, expression: string, extra = '', min = 1
) {
  return [
    ...(prose ? [prose, ''] : []), '```answer-ui-v1',
    'function Answer() {',
    '  const [n, setN] = useState(' + start + ')',
    '  const result = ' + expression,
    '  return <stack>',
    '    <input type="range" label="' + label + '" min={' + min + '} max={' + max + '} value={n} onChange={setN} />',
    extra,
    '    <metric label="' + metric + '" value={result} />',
    '  </stack>', '}', '```',
  ].join('\n');
}

const square = '<svg width={180} height={180} label="Square"><rect x={4} y={4} width={20*n} height={20*n} fill="signal" /></svg>';
const swatch = '<box label="Swatch" fill={result}><text>Color</text></box>';
const hex = 'Math.round(n).toString(16).padStart(2, "0").toUpperCase()';
function bars(first: number) {
  return '<chart kind="bar" label="Harvest" labels={["Bed 1","Bed 2","Bed 3"]} values={[' + first + ',9,6]} mark={n-1} />';
}

export const scripts: Record<string, Script[]> = {
  'trace-sum': [
    { plan: ['execution'], text: slider('After one item the sum is 3.', 'Items added', 1, 3,
      'Sum', '[3, 8, 2].slice(0,n).reduce((s,x) => s+x,0)') },
    { plan: [], text: '11' },
    { plan: ['execution'], text: slider('', 'Items multiplied', 2, 3,
      'Product', '[3, 8, 2].slice(0,n).reduce((s,x) => s*x,1)') },
  ],
  'join-costs': [
    { text: '12' },
    { tool: 'records', text: slider('The join counts A twice.', 'A matches', 2, 4, 'Joined cost', '7*n + 5') },
    { plan: ['records'], text: slider('', 'B matches', 1, 4, 'Joined cost', '14 + 5*n') },
  ],
  'utf8-cart': [
    { plan: ['encoding'], text: slider('', 'Copies', 3, 5, 'Bytes', '2*n', '<text>{"ééééé".slice(0,n)}</text>') },
    { plan: ['encoding'], text: slider('Each euro sign takes three UTF-8 bytes.', 'Copies', 2, 5, 'Bytes', '3*n', '<text>{"€€€€€".slice(0,n)}</text>') },
    { plan: [], text: '12' },
  ],
  'tile-edge': [
    { plan: ['geometry'], text: slider('Multiply the side length by itself.', 'Side', 4, 8, 'Area', 'n*n', square) },
    { plan: ['geometry'], text: slider('', 'Side', 6, 8, 'Perimeter', '4*n', square) },
    { plan: [], text: 'December' },
  ],
  'drone-time': [
    { text: '6' },
    { plan: ['kinematics'], text: slider('', 'Seconds', 2, 6, 'Position', '12 - 3*n', '', 0) },
    { plan: ['kinematics'], text: slider('Distance uses the magnitude of velocity.', 'Seconds', 3, 6, 'Distance', '3*n', '', 0) },
  ],
  'pie-eighths': [
    { defaults: ['quantities'], text: slider('', 'Eaten', 3, 8, 'Left', '(8-n) + "/8"',
      '<strip fractions={[["Left",8-n,8]]} />', 0) },
    { plan: [], text: '3/4' },
    { plan: ['quantities'], text: slider('Eight equal slices make a whole.', 'Slices left', 6, 8,
      'Percent', '(100*n/8) + "%"', '<strip fractions={[["Left",n,8]]} />', 0) },
  ],
  'cafe-timer': [
    { plan: ['quantities'], text: slider('Setup leaves 80 minutes for service.', 'Setup', 10, 30, 'Service minutes', '90-n', '', 0) },
    { plan: [], text: '65' },
    { defaults: ['quantities'], text: slider('', 'Break', 15, 30, 'Service minutes', '80-n', '', 0) },
  ],
  'blue-code': [
    { plan: ['color'], text: slider('', 'Blue', 16, 255, 'Hex', '"#2244" + ' + hex, swatch, 0) },
    { plan: ['color'], text: slider('Increase green while keeping red and blue fixed.', 'Green', 68, 255,
      'Hex', '"#22" + ' + hex + ' + "10"', swatch, 0) },
    { plan: [], text: '#228010' },
  ],
  'ticket-copy': [
    { text: 'Tickets are ready.' },
    { plan: ['revision'], text: slider('Tickets takes a plural verb.', 'Version', 1, 2,
      'Copy', 'n === 1 ? "Tickets is ready." : "Tickets are ready."') },
    { plan: ['revision'], text: slider('', 'Version', 1, 2,
      'Copy', 'n === 1 ? "Tickets are ready." : "Your tickets are ready."') },
  ],
  'garden-bars': [
    { text: slider('Bed 2 grew 9 tomatoes.', 'Bed', 2, 3, 'Tomatoes', '[4,9,6][n-1]', bars(4)) },
    { plan: [], text: slider('', 'Bed', 1, 3, 'Tomatoes', '[7,9,6][n-1]', bars(7)) },
    { text: '22' },
  ],
  'compass-ferry': [
    { plan: [], text: '90' },
    { plan: ['direction'], text: slider('', 'Turns', 1, 4, 'Bearing', '(90+90*n)%360') },
    { tool: 'direction', text: slider('Each counterclockwise turn subtracts 90 degrees.',
      'Turns', 2, 4, 'Bearing', '(450-90*n)%360') },
  ],
  'crate-orders': [
    { text: [
      '```answer-ui-v1',
      'function Answer() {',
      '  const [n, setN] = useState(2)',
      '  const [jars, setJars] = useState(3)',
      '  return <stack>',
      '    <input type="range" label="Crates" min={1} max={5} value={n} onChange={setN} />',
      '    <input type="range" label="Per crate" min={1} max={5} value={jars} onChange={setJars} />',
      '    <metric label="Jars" value={n * jars} />',
      '  </stack>', '}', '```',
    ].join('\n') },
    { plan: [], text: '12' },
    { text: slider('Twelve jars cost 24 dollars.', 'Quantity', 12, 20, 'Dollars', '2*n') },
  ],
};
