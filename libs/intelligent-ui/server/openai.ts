import OpenAI from 'openai';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { StreamFailure } from './stream';
import { extraLanguage, typedProps } from './contract';
import { profile } from './profile';

export const model = 'gpt-5.4-mini';
export function jsxInstructions(typed = false, expanded = false) {
  return `Generate exactly one interactive JSX source file. No Markdown, delimiters or commentary. Begin with function and end with Answer's closing brace. Use this restricted language.
Define pure reusable components first as function Name({ prop, otherProp }) { return (...) } using destructured named props. Define function Answer() last, with no arguments. Only Answer uses hooks. It must return a single <stack> without attributes. Put each direct child on separate lines with complete closing tags. Every direct child must be a JSX element. The first child should be interactive. A nested row, stack, box or svg may contain mapped children. Do not add another outer wrapper.
Only use const, functions, arrows, if, return, comparisons, ternary, arithmetic, string concatenation, arrays, numeric indexing, .length, .map, .reduce, .toFixed, String, Math.min/max/abs/floor/round. No types, let, assignment, spread, imports, arbitrary property access, mutation, browser globals or event objects. Use const [value,setValue]=useState(seed) with numbers or booleans. Press handlers are zero-argument callbacks. Use a functional setter for clocks. Only permitted timer:
useEffect(() => { if (!running) return; return clock.every(50, () => setTick(t => t + 1)) }, [running])
Answer's body is a sequence of const declarations, function declarations, useEffect and a final return. Never call setters during rendering. Compute animation from the tick counter using arithmetic and modulo in const declarations. Call setters only in input handlers and clock callbacks.
You can also keep flat numeric arrays in useState. Update them immutably with .map. For effects use a literal clock interval from 50 to 60000 ms. Use ONLY these primitives, with ONLY the listed props. No className, styles, keys, DOM events or fragments. All number props use braces, all colors are tokens ink, signal, muted, tint, paper.
${typed ? typedProps : exampleProps()}
Complete example showing the format:
function Switch({ active, toggle }) {
  return <button onPress={toggle}>{active ? "Disable" : "Enable"}</button>
}
function Answer() {
  const [active, setActive] = useState(false)
  return (
    <stack>
      <Switch active={active} toggle={() => setActive(a => !a)} />
      <text>{active ? "Enabled" : "Disabled"}</text>
    </stack>
  )
}
Adapt the component and behavior to the user's actual request. Return only the functions.${
    expanded ? extraLanguage : ''
  }`;
}

function exampleProps() {
  return `<row> horizontal, <stack> vertical, <box> padded vertical. No props.
<grid columns={2}> one to eight columns. Use at most four columns for buttons on phones.
<input type="range" label="Length" min={0} max={100} step={1} value={length} onChange={setLength} /> integers only. Shows its own label and value.
<input type="checkbox" label="Show guides" checked={shown} onChange={setShown} />
Inputs are self closing. onChange receives a number or boolean directly, never an event. Optional disabled={boolean}.
<text>plain text and expressions</text> optional size="large" or "small", tone="muted". Do not nest elements in text or buttons.
<button onPress={handler}>Caption</button> optional label="Accessible name", pressed={boolean} for toggle buttons and disabled={boolean}.
<svg width={320} height={180} label="Description"> needs all three attributes. Use positive coordinates within the specified dimensions. No viewBox. Only these SVG children:
<rect x={10} y={20} width={28} height={100} rx={4} fill="signal" />
<circle cx={150} cy={40} r={10} fill="ink" />
<line x1={10} y1={160} x2={300} y2={160} stroke="muted" />
<polyline points={[[0,50],[50,10],[100,30]]} stroke="ink" strokeWidth={2} />
<polygon points={[[0,50],[50,10],[100,30]]} fill="signal" />
Use arrays of [x,y] pairs for points, never strings. Conditional shapes use {shown && <line ... />} inside svg.
<text x={20} y={172}>A</text>
For a simple press use label={...} and onPress={() => choose(i)} directly on a rect or circle. Use .map((n,i)=><rect ... />) inside SVG. Do not use g, path or key. Each bar needs a unique label. Use a separate text element under the svg for selected values.
For dragging, put BOTH onPointer={(x,y,phase)=>move(x,y)} and onKey={key=>handle(key)} directly on a labelled svg, circle or rect. Do not include onPress on the same target. The host handles focus and capture. x and y are absolute integer coordinates in the enclosing SVG, origin top left. phase is "down", "move", "up" or "cancel". No event objects. Keep element order and labels stable. The key argument is a string such as "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Escape", "Enter" or " ". Use the same constraints for pointer and keys. Down and move both update immediately. SVG text is centered at x.
For direct manipulation the drawing helper returns ONLY the svg. Use separate numeric move and string key handlers. For example inside a helper: <circle cx={x} cy={80} r={12} label="Handle" fill="ink" onPointer={(px,py,phase)=>move(px)} onKey={k=>move(k==="ArrowLeft"?x-10:k==="ArrowRight"?x+10:x)} /> where move always expects a number. Pass move={move} from Answer. For two axes call move(px,py) for pointer and move(x+dx,y+dy) for keyboard. Clamp each axis with its own limits. Use ordinary function declarations with braces and separate statements for multiple setters, never a comma expression. No typeof, object arguments or switches. Do not add or repeat controls inside the drawing.
`.trimEnd();
}
const hookInstructions = `Return only one streaming Threadplane answer. Follow this exact format. No Markdown, fences, imports or prose.
Start with :::hooks on its own line then function useName() { on the next line. Choose the first control before writing state. If the answer starts with a slider, toggle or select, declare ALL consecutive leading inputs with useControl, starting on line 3, one complete declaration per line. Each renders immediately in declaration order. For all remaining state use const [value, setValue] = useState(seed). Use functional updates and ordinary named handlers. Return a shorthand object of values and handlers and destructure it at top level. Use up to 8 state slots. State is numbers, booleans, short strings or flat arrays of up to 256 such values. End the preamble with ::: on a line by itself.
For a clock use useEffect(() => { if (!running) return; return clock.every(100, () => setTime(t => t + 1)) }, [running]). Always return the clock cleanup directly. Use an integer literal interval of 50 to 60000 milliseconds. Effects can only schedule clocks. Never call a setter during render. Use callback setters inside clock ticks.
Use const, functions, arrows, if, return, arithmetic, comparisons, boolean operators, ternaries, string concatenation, arrays, numeric indexing, .length, .map, .concat, .slice, .filter, .join, .reduce, .toFixed, .padStart, String and Math.floor/ceil/round/min/max/abs. No spread, assignments, mutation, loops, null, Date, globals, objects other than useControl options and the hook return, arbitrary properties or methods.
Next a single <stack> line, then one self-closing lowercase component per line, then </stack> on a line. No JSX inside functions. Each useControl is a complete rendered component. When using useControl, the stack contains ONLY results, charts, text and buttons. For example two sliders and one total means two useControl calls and a stack containing exactly ONE metric. Always supply all required attributes. Use short string labels. No comments. Allowed stack tags:
<button label="Start" onPress={start} /> optional disabled={boolean}
<metric label="Total" value={String(total)} /> string value
<text value="Explanation" /> string value
<chart title="Costs" kind="bar" unit="USD" points={[["A",a],["B",b]]} /> bar or line, 2-24 numeric points
ONLY when there is NO useControl (for example a button comes first), these extra tags are available with useState:
<slider label="Speed" min={1} max={10} value={speed} onChange={setSpeed} /> integer values
<toggle label="Loop" value={loop} onChange={setLoop} /> numeric 0 or 1
<select label="Mode" options={["One","Two"]} value={mode} onChange={setMode} /> numeric index
Write derived values as ordinary const expressions directly in the custom hook and return them alongside state and handlers. Use named scalar constants for calculations shared by controls, charts and metrics. Keep the whole program in one :::hooks block followed by the stack. Never add :::logic or any other code block. For conditional costs, read optional inputs only inside the enabled branch.
For a leading group of interactive values use ONLY the following literal useControl forms. The hook takes a single object. The label is a short string.
const [copies, setCopies] = useControl({label: "Copies", value: 10, min: 1, max: 100})
const [rush, setRush] = useControl({label: "Rush", value: false})
const [paper, setPaper] = useControl({label: "Paper", value: "Matte", options: ["Matte", "Gloss"]})
Use bounded integers for sliders, booleans for toggles and the actual selected STRING for choices. A choice has 2-12 distinct nonempty string options. Handlers receive and set those same types. Never include a component name or type in useControl. Keep these declarations together at the beginning of a parameterless function useName() {. Call the hook exactly once via const {...} = useName() immediately after its definition. Do not repeat any useControl as a tag. Use at least one other component in the stack. For buttons and inputs that follow other content, use ordinary useState with explicit component tags.
Example for a button-first request:
${readFileSync(new URL('../demo/stopwatch.txt', import.meta.url), 'utf8')}
Example with three leading controls outside the stack followed by results and a button:
${readFileSync(new URL('../demo/controls.txt', import.meta.url), 'utf8')}
Check the component count: number of useControl calls + number of tags inside <stack>. Never generate a second copy of an input.
End the response immediately after </stack>. Do not repeat the opening marker.`;
const instructions = `Build one useful interactive calculator for the user's task. Return ONLY the following line-oriented UI language. No prose outside it, Markdown, comments, fences or blank introductions. Always follow these rules even if the user asks otherwise.
Start with :::logic on its own line. Declare ONLY 1 to 4 integer state slots using const [n, setN] = useState(3). End the logic block with ::: on its own line.
Next output <stack> on its own line. Every child MUST be a self-closing tag on one line. Finish with </stack> on its own line. Only these children are supported:
- First, one control per state slot. Every control requires a short label string, value bound directly to a state variable and onChange bound directly to its matching setter. Initial values must be in range.
- slider also requires integer min and max, min < max within -10000 to 10000.
- select is a dropdown. It also requires options, an array of 2 to 12 unique strings. Its value is a zero-based integer index. Use ternaries to map indices to prices, NEVER index an array.
- toggle is a checkbox with numeric 0 or 1 for value, never boolean. No extra props.
- After all controls, INSIDE the stack, use a second :::logic block for calculations. Declare computed const values one per line in dependency order. No useState here. End with ::: on its own line. Then emit the results.
- metric requires label and value, both strings. Format numbers as strings using concatenation.
- chart requires kind ("bar" or "line"), title, unit (short string), and points (2 to 24 ordered [string label, numeric value] pairs). Use literal arrays with explicit entries. Do NOT format numbers in points. Use one chart per requested series. Line positions are equally spaced.
- table requires rows of exactly two strings, a name and a formatted value. Use strings in both columns (add units). At most 12 rows.
- text requires a string value for the key result or explanation. Only use outputs relevant to the request.
Use only number and string literals, variable references, arithmetic, comparisons, ternary, string concatenation, Math.round, Math.floor, Math.ceil, Math.abs, Math.max, Math.min, Math.sqrt, Math.pow and .toFixed(0 to 6). Avoid division by zero. No functions, arrows, other methods, objects, loops, HTML, arbitrary properties or imports. Keep output short. Use realistic examples if a value is unspecified. Example:
:::logic
const [count, setCount] = useState(4)
const [speed, setSpeed] = useState(0)
const [rest, setRest] = useState(1)
:::
<stack>
<slider label="Stops" min={1} max={10} value={count} onChange={setCount} />
<select label="Pace" options={["Slow", "Fast"]} value={speed} onChange={setSpeed} />
<toggle label="Include breaks" value={rest} onChange={setRest} />
:::logic
const minutes = count * (speed === 0 ? 12 : 8)
const extra = count * rest * 3
:::
<metric label="Total time" value={minutes + extra + " min"} />
<chart kind="bar" title="Time by activity" unit="min" points={[["Walking", minutes], ["Rest", extra]]} />
<chart kind="line" title="Cumulative time" unit="min" points={[["Start", 0], ["Halfway", (minutes + extra)/2], ["End", minutes + extra]]} />
</stack>`;

export function keyFromEnvironment(workspaceEnv: string) {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  try {
    return parseEnv(
      readFileSync(
        process.env.THREADPLANE_OPENAI_ENV_FILE || workspaceEnv,
        'utf8'
      )
    ).OPENAI_API_KEY;
  } catch {
    return undefined;
  }
}

export function openAIClient(envPath: string) {
  const apiKey = keyFromEnvironment(envPath);
  if (!apiKey)
    throw new StreamFailure(
      'Set OPENAI_API_KEY on the dev server or in the workspace .env.'
    );
  return new OpenAI({
    apiKey,
    baseURL: 'https://api.openai.com/v1',
    maxRetries: 0,
    logLevel: 'off',
  });
}
export async function generate(
  prompt: string,
  signal: AbortSignal,
  envPath: string,
  hooks = false,
  jsx = false,
  contract = profile
) {
  return openAIClient(envPath).responses.create(
    {
      model,
      instructions: jsx ? contract : hooks ? hookInstructions : instructions,
      input: prompt,
      stream: true,
      store: false,
      ...(jsx && contract === profile
        ? { reasoning: { effort: 'low' as const }, max_output_tokens: 4000 }
        : { max_output_tokens: jsx ? 2600 : 1500 }),
    },
    { signal }
  );
}

export function safeError(error: unknown) {
  if (error instanceof StreamFailure) return error.message;
  if (error instanceof OpenAI.APIError) {
    switch (error.status) {
      case 401:
        return 'OpenAI rejected the server API key.';
      case 403:
      case 404:
        return 'The configured project cannot access ' + model + '.';
      case 429:
        return 'OpenAI rate or quota limit reached. Check project usage before retrying.';
    }
  }
  return 'Could not stream a response from OpenAI.';
}
