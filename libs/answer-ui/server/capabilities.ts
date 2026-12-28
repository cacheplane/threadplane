import { propTypes, signatures } from './contract';
import { agentPlan } from './agent-intent';
import { semanticPolicy } from './semantics';
import { followUp, noNewView, viewRequest, type FollowUpRule } from './conversation';
import type { AnswerUiCapability, AnswerUiControlKind, AnswerUiSelection } from '../src/settings';
import { guestRules, localTools, messageProfile } from './profile';

type Tag = keyof typeof signatures;

function props(tags: Tag[]) {
  return tags.map(tag => signatures[tag]).join('\n').replace('tone?:"muted"', 'tone?:Paint');
}

// These are inclusion hints, never a validator or an authorization boundary.
// Keep patterns portable to Python re.ASCII. Match lower-case text by code point.
function group(name: AnswerUiCapability, pattern: RegExp, tags: Tag[], guidance: string | { legacy: string }) {
  const local = tags.filter((tag): tag is keyof typeof localTools => tag in localTools);
  const components = [props(tags), ...local.map(tag => localTools[tag])].join('\n');
  // Grams and reduced motion appear outside drawing and physics questions.
  const names = tags.map(tag => (tag === 'g' || tag === 'motion' ? '<' : '\\b') + tag);
  return {
    name,
    pattern: `(?:${names.join('|')})\\b|${pattern.source}`,
    text: [components, typeof guidance === 'string' ? guidance : guidance.legacy].filter(Boolean).join('\n'),
    // Preserve historical format directives only for the two routed policies.
    ...(typeof guidance === 'string' ? {} : { agentText: components }),
  };
}

const groups: ReturnType<typeof group>[] = [
  group('encoding',
    /\b(?:utf[ -]?(?:8|16)|code ?points?|graphemes?|emojis?|combining marks?|byte length|nfc|nfd)\b|^(?=[\s\S]*(?:[\u0300-\u036f]|\u200d|[🌀-🫿]))[\s\S]*\b(?:length|characters?|bytes?|count\w*)\b/u,
    ['unicode'], ''),
  group('kinematics',
    /\b(?:displacement|position[ -]time|velocity[ -]time|distance[ -]time|velocity graph|signed area)\b|\bm\/s\b|\b(?:position|velocity)\b[\s\S]{0,100}\b(?:seconds?|speed|time|distance)\b/,
    ['motion'], ''),
  group('execution',
    /\b(?:code|program|runtime|runs?|trace|loop|arrays?|strings?|lists?|stack|queue|index|iteration|sort|search|tree|recursive|recursion|function|tasks?|async|await|threads?|process|promise|callback|cache|requests?|server|client|events?|order|algorithm|python|javascript|typescript|css|html|sql|queries|query|api|database|memory|node|tests?|bugs?|debug|error|git|logs?|retries|retry|exports?|attempts?|filter|prefix|limit|counterexamples?)\b|=>|\w\([^)]{0,80}\)/,
    ['cells', 'graph', 'sequence', 'tokens', 'traces', 'counterexample'],
    'For execution link a player to code. From ordered [line,state] pairs including repeated visits and return, use const [line,state]=trace[i] and <code language="js" lines={source} mark={line} notes={[[line,state]]} />. Number code lines from 1, collection positions from 0. Use cells for indexed data, graph for dependencies, sequence for messages between actors.'),
  group('records',
    /\b(?:sql|join\w*|matches|matched|records?|rows?|datasets?|duplicates?|histograms?|distributions?|observations?|samples?|bins?|median|outliers?|box ?plots?|frequenc\w*)\b|\t/,
    ['lineage', 'distribution'],
    'Give distribution the raw observations. Set histogram start at or below the minimum and choose width for at most 24 left-inclusive bins.'),
  group('revision',
    /\b(?:edit\w*|wording|revis\w*|copy|rewrite|draft\w*|paragraph|proofread|typos?|replac\w*|versions?|screenshots?|captures?|images?|photos?|overlay|pixels?|crops?)\b|@[\w.-]+/,
    ['edits', 'regions'],
    { legacy: 'For a supplied revision, open with the finding unless the user wants the view alone.' }),
  group('quantities',
    /\b(?:equation|distribut\w*|fractions?|intervals?|shares?|split|budget|minutes?|hours?|schedules?|durations?|total|solv\w*|algebra|inequalit\w*|number ?line|balance)\b|\d\/\d|\bx\s*=|[0-9]x\b/,
    ['equation', 'balance', 'strip', 'numberline'],
    'Use balance alone for a fixed total with one unknown, even when counts change. For equal shares use strip. Reveal summands and total on a common denominator with a player. On a numberline use mark, step and onMark to move a point.'),
  {
    name: 'color',
    pattern: /\b(?:colou?rs?|spectrum|wavelengths?|swatch(?:es)?|rgb|hexadecimal)\b|#[a-f\d]{6}\b/.source,
    text: 'For a hex color, format each byte with Math.round(value).toString(16).padStart(2, "0").',
  },
  group('geometry',
    /\b(?:draw\w*|sketch\w*|illustrat\w*|visu\w*|diagram\w*|drag\w*|shapes?|squares?|circles?|arc|triangle\w*|radius|angles?|rotation|rotate|slopes?|slic\w*|cubes?|section\w*|planes?|area|volume|scale|distance|motion|light|orbit\w*|moon|sun|earth|seasons?|shadows?|waves?|lens|animation|path|geometry|dimensions?)\b/,
    ['slice', 'svg', 'g', 'rect', 'circle', 'ellipse', 'sector', 'polygon', 'line', 'polyline', 'arc', 'path'],
    'The slice camera rotates by drag or arrows. Home resets the view. Moving the plane shows its distance from the start. Only shapes, text and g go inside svg. Use width 340, height up to 540. Put names beside marks. Draw to scale, keep captions outside, and connect the drawing to the controls. A drag updates a circle centre or rect origin.'),
  group('direction',
    /\b(?:bearings?|headings?|vectors?|angles?|speed|velocities|velocity|forces?|resultant|(?:cross|tail|head)?winds?|drift|north|south|east|west|runways?|knots?|kts?|aircraft|routes?|course|tracks?|compass|aviation|altitude|flight|flying|airport|landings?|climb|descent|pilots?)\b|°/,
    ['vectors', 'map', 'compass', 'runway'],
    'Bearings are degrees clockwise from north. Use vectors for forces or speeds. Host computes sum and components. Use compass for directions and map for positions in one unit of distance. Use runway for distances along a strip.'),
];

const start = `Respond in Markdown. Answer the exact question. Honor literal output limits first. “Just the number” omits units. Judge a named method separately from whether its result is valid. Verify arithmetic, units and assumptions. Use plain text math.
The latest user statement or action wins. A settings note describes control values. Apply later statements over those settings unless the note records a still later move. Without a note retain stated values and make no claim about control positions. Recalculate affected results. Never invent measurements or evidence.`;

const example = `  const [n, setN] = useState(4)
  return <stack>
    <input type="range" label="Side" min={0} max={10} value={n} display={n + " cm"} onChange={setN} />
    <metric label="Area" value={n*n + " cm²"} />
  </stack>`;

const core = `These JSX rules apply only inside interactive blocks. Each is a complete file in its own fence.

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

const componentRules = `Self-close inputs and displays. Put a caption inside buttons. Use strings for choice and select, with 2–5 short options for choice. Range and number step ≥0.001.
Use table for up to 64 rows of 1–8 columns. Preserve quotations. Use a chart for series, plot for relationships and thresholds. Use steps with checked and onChange for a checklist. A player has a zero-based step. Keep thresholds reachable and compare the same inputs. At most 16 states, 32 children, 512 items per child, 128 points per line. Keep prose and starting values in agreement.`;
const layout = `Use a grid for peers, stack for steps. Start at the user's case. Give the reader a way to test the result. Keep it near what changes it. Check that every control visibly changes a result and every named case is reachable. Prefer built-in interactions. Keep controls in useState, fixed data as text. ${componentRules}`;
const end = `${layout}
Decide the format afresh for this turn. Respect explicit output constraints first. If the reader asks for just a view or an exercise with no explanation, give only the fence.`;

// Compose independent signals at the start of a turn. A failed conjunction
// should never retry each scan at every offset in a pasted program.
function together(...signals: RegExp[]) {
  return signals.map(signal => '(?=[\\s\\S]*?(?:' + signal.source + '))').join('');
}

const compare = /\b(?:compare(?!\()|contrast|each of|both (?:ways|orders|cases|versions)|trade.?offs?|side.by.side|step by step|walk (?:me |us )?through|replay|vary|try (?:each|both|different)|(?:give|make|show) .{0,20}(?:drawing|sketch|diagram)|let me (?:change|try|see|step|pick|move|vary|switch|edit|check|test|choose|adjust|rotate|drag|scrub|wipe|play|compare))\b/;
const decision = /\b(?:which|where|when)\b.{0,35}\b(?:should|best|better|want|need|prefer|makes? sense|worth)\b/;
const change = /\b(?:what if|why|instead|rather|misread|correction)\b/;
const scale = /\b(?:split|across|per|parallel|doubl\w*|halv\w*|faster|slower|higher|lower|grows?|rate|remov\w*|increas\w*|decreas\w*|total)\b/;
// A decimal or a dotted version number is one input.
const twoValues = /\b\d[\s\S]*?\b(?<!\d\.)\d/;
const supplied = new RegExp(twoValues.source + '|[{}=]');
const investigate = /\b(?:why|how (?:do|does|would)|explain|expect\w*|happen\w*|actually|instead|different|before|after|between|both|should|each)\b|\?\?|\b\w*error:/;
const limits = /\b(?:nothing else|one (?:word|line|sentence)|short answer|just (?:the|send|give|list)|(?:answer|number|code) only|no (?:example|diagram|block))\b/;

// A request to draw a relationship differs from a request to sketch a reply.
// Require a corresponding task before treating a list or colour as input.
const illustrate = /\b(?:can|could|would) (?:you|we) (?:draw|sketch|animate|trace|visuali[sz]e|diagram|map out) (?:who|where|how|what|the (?:path|order|flow|steps))\b/;
const list = /\[[^\]\n]{1,100},[^\]\n]{0,90}\]/;
const transform = /\b(?:what (?:exactly |actually )?(?:comes? out|happens?|does .{1,30} look like)|at the end)\b/;
const colour = /#[0-9a-f]{6}\b/;
const contrast = /\b(?:accessible|accessibility|contrast|background|colou?r|text on)\b/;

// Numbers alone can be a lookup. Look for a decision, a change of scale
// or a detailed account with observations to explain.
const worked = '^(?![\\s\\S]*?' + limits.source + ')(?:' + [
  together(compare),
  together(illustrate),
  together(list, transform),
  together(colour, contrast),
  together(/\d/, decision),
  together(/\d/, change, scale),
  together(/[\s\S]{100}/, investigate, supplied),
].join('|') + ')';

// A length limit on a caption must leave the requested chart available.
// Only an affirmative output clause can suppress a whole answer format.
const directive = /(?:^\s*|[.!?:,;\n][ \t]*|(?=\bi (?:want|need|would like) ))/.source
  + /(?:(?:can|could|would) you |i (?:want|need|would like) )?(?:please )?/.source
  + /(?:(?:give|show|send|tell|return|write|provide)(?: me)? |(?:answer|reply|explain) in )?/.source;

// A short question can still introduce a new problem. Keep the full set of
// selected controls available even when the likely answer is a single fact.
const clarification = /^(?!.*\bhow \w+\b.*\d)(?=[^\n]{1,100}$)/.source
  + /(?!.*\b(?:if|why|should|worth|total|per|instead|than|order|vary|chang\w*|adjust|compare|better|each|try|show|draw|plot|chart|graph|diagram|trace|interactive|slider|tool)\b)/.source
  + /(?:in (?:[\w-]+ ){0,2}[\w-]+, )?(?:(?:so|and|but|ok|wait|then)[, ]+)*/.source
  + /(?:(?:is|are|was|were|does|do|did|will|would|has|have)\b|(?:what|when|where|who|which)(?: (?:did|was|were|is|are)|['’]s(?!.*\bwhat (?:do|does)\b))\b|how (?:long|much|far|many|fast|often)\b|convert\b|in \w+(?: please)?[.!?]*$)/.source;

// A choice across supplied values may need a demonstration even when
// the whole question fits on one line.
const comparison = /^(?!.*\b(?:only|just|return|give me|write|no example)\b)/.source
  + together(twoValues, /\b(?:which|or|show|explain|where|did|see)\b/);
// The new condition can be the entire follow-up. A request to report
// a single substituted value still has priority over this default.
const revision = /^(?![\s\S]*?\b(?:only|instead of|just (?:the|give|send)|one (?:sentence|word)|short answer|caption|write|wording|quote|copy|rewrite|no (?:diagram|example))\b)/.source
  + together(
    /\b(?:what if|what about|what would|suppose|assum\w*|what changes|what happens|same (?:thing|one|problem|question) but|and (?:with|at|for|if)|instead|twice (?:as|the)|doubl\w*|halv\w*|replace|scratch that|now)\b/,
    /\d|=>|\b(?:what if|what would|same thing but|twice (?:as|the))\b/
  );
const standalone = /^(?:(?:can|could|would) (?:i get|you (?:show|give|make)(?: me)?)|(?:please )?(?:show|give|make)(?: me)?|i (?:want|need)) (?:a|the) stand[ -]?alone (?:live |interactive )?(?:version|view|preview|replay|tool|calculator|demo|widget|diagram|chart)\b/.source;

const wordsOnly = directive + /(?:(?:and )?in plain text|(?:answer |reply )?without (?:a |the )?(?:widget|interactive (?:block|example)))[.!?\s]*$/.source;
const delimited = directive + /just (?:the )?(?:numbers|letters|words|values|digits) (?:separated by |joined (?:by|with) |with )(?:a )?(?:comma|space|tab|semicolon|pipe)s?[.!? ]*$/.source;
const literal = directive + /(?:now )?(?:(?:give|send|return|write|state|report)(?: me)? (?:the |that |its )?(?:answer|result|value|number|total|output) in (?:words|plain text|one (?:digit|word|line|sentence))[.!\s]*$|(?:reply|respond|answer) with (?:just|only) (?:the |a )?(?:number|count|digit|letter|word)\b)/.source;

// A fixture can include several numbers and ask for a single expected value.
const expectedValue = /^(?!.*\b(?:why|explain|interactive|compare|show|walk|demonstrate|trace|let me|chart|replay|diagram|slider|widget|tool|table)\b)(?=.*\b(?:snapshot tests?|fixtures?|expected[- ](?:output|value))\b).*\b(?:what|which)\b.{0,85}\?/.source;

// A position, a named reading or a check on a supplied measurement can
// still ask for one result when a condition contains "if" or "should".
const singleReading = /^(?=.*\d)(?!.*\b(?:what if|show|compare|why|interactive|vary|drag|adjust|chang\w*|watch|switch|diagram|instead|slider|draw|plot|let me|try|step|test|edit|both|trace|replay|example)\b)/.source
  + /[^\n]{0,200}\b/.source + '(?:' + [
    /how (?:far|long|fast|high|wide) should (?:i|we|it|the \w+) (?:move|go|travel|be|run|take)/,
    /what (?:\w+ ){0,2}(?:do|should|would|will) (?:i|we|you) (?:read|get|measure|see) (?:at|for|after|with)/,
    /where(?:['’]s| is) (?:the|our|my|its) (?:midpoint|cent(?:re|er)|endpoint|intercept|intersection|origin|peak|vertex)/,
    /which \w+ (?:are|is) (?:on|off|active|selected|enabled|set)(?: now)?(?=\?)/,
    /where (?:does|will|would) .{1,40} (?:start|end|land|stop|sit)/,
    /what(?:['’]s| is) (?:the |my |our )?[\w-]+ (?:now|this time|then)/,
    /is .{0,32}\d+(?:\.\d+)? (?:a bug|a mistake|an error)/,
  ].map(question => question.source).join('|') + ')' + /\b[^.!?]{0,50}\?$/.source;

const fixedResult = /^(?=.*(?:\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|half|twice)\b))/.source
  + /(?!.*\b(?:why|should|worth|instead|difference|change|changing|vary|adjust|try|compare|build|switch|interactive|let me|chart|diagram|plot|if)\b)/.source
  + /[^\n]{0,220}\b(?:how (?:many|much|long|far|fast|soon|wide|high|deep|tall|heavy)|(?:largest|smallest|biggest|longest|shortest) \w+ (?:\w+ )?(?:i|we) can|what (?:fraction|percentage|proportion)|what(?:['’]s| is) (?:the|its|my|our|that))\b/.source
  + /(?:[^?!.\n]|\.(?=\d)){0,78}\?(?: (?:assume|treat|use|ignore|round|take|(?:i['’]d like |give me )?(?:the )?(?:answer|result) in|(?:whole|integer|metric) (?:numbers?|units?))\b[^?!\n]{0,80})?$/.source;

// Spoken answers and copy-ready tables are deliverables even if the
// surrounding question describes a calculation or asks about software.
const spoken = /^(?!.*\b(?:interactive|example|show|let me|graph|chart|diagram|table|compare|slider|toggle|widget|checkbox|draw|plot|animate|replay|visuali[sz]e)\b).*\b(?:in my head|mental (?:maths?|arithmetic)|say (?:it |that )?(?:out loud|aloud)|verbally|in a sentence)\b/.source;
const artifact = directive
  + /(?:(?:just|only) (?:show )?(?:the |a )?(?:[\w/-]+ ){0,2}(?:editor|model|calculator|converter|tool|diagram|chart|plot|view|pager|widget|table|simulation|demo|preview|replay|sketch|comparison)s?(?=$|[,!.?]| (?:please|for|this time)\b)|put [^?!.]{1,60}? (?:in|into) (?:a|one|a single) (?:compact )?table\b)/.source;

const standaloneInteraction = directive
  + /(?:just|only) (?:an? |the )?(?:interactive|live|editable) (?:[\w-]+ ){0,4}[\w-]+[.!?,] *(?:no|without) (?:explanation|text|prose)[.! ]*$/.source;
const requestControl = /\b(?:give me|can i (?:get|have)|i (?:want|need)|(?:can|could|would) you (?:add|include|give me|show me|make)) (?:an? |the |another )?(?!(?:how |what |to ))(?:\w+ ){0,2}(?:slider|toggle|widget|checkbox|interactive (?:example|model|diagram|chart))\b/;
const codeOnly = directive + /(?:i only (?:want|need)|just (?:give|send) me) (?:the |a )?(?:\w+ )?(?:code|script|markup)(?:,? please)?[.!?]*$/.source;
const oneOutput = directive + /just (?:the |a )?working (?:code|sql|regex|query|command|snippet|function)(?:[.?!]|$)/.source
  + '|' + directive + /(?:reply with |respond with )?(?:the |a |one |a single )?(?:digits?|numbers?|value|answer|title|line|(?:\w+ )?expression)(?: alone| only| please)?[.!?\s]*$/.source;

// Limit the whole response only when the instruction is a delivery clause.
// "One line per label" and a length limit on a chart caption are local.
const noVisual = noNewView + /(?![\s\S]*?\b(?:interactive|graph|plot|table|diagram|chart|slider|toggle|controls?|let me|replay|draw|drag|animate|widget|step through)\b)/.source;
const brief = /(?:and |ok |in |only |i only need )?(?:a )?/.source + '(?:'
  + /(?:one|two|a single|1|2) (?:short )?(?:sentences?|words?|lines?|liner)/.source
  + /(?: (?:for|to|plus) [^?!.\n]{1,60}|, (?:why|how) [^?!.\n]{1,60}| (?:\w+ )?(?:title|comment)(?: for [^?!.]{1,32})?| each)?/.source
  + '|' + /\d+ words? (?:max|or less)|yes or no(?: and why)?|short (?:answer(?: is enough)?|please|pls)|no (?:demo|example|picture|formatting|notes)|nothing else/.source + ')'
  + /(?:,? please)?[.?!\s]*$/.source;
const copyOnly = /(?:just (?:list|spell) (?:it|them|that)(?: for me)?|(?:just|only) (?:the |a )?(?:\w+ )?(?:digit|field|title|line|sentence|label)|(?:one|a|the) (?:\w+ )?label only|just list [^?!.\n]{1,50} in words)(?:,? please)?[.!?]*$/.source;
const delivery = noVisual + '[\\s\\S]*?' + directive + '(?:' + brief + '|' + copyOnly + ')';

// A return value can be a literal even if the call contains several numbers.
const oneOutcome = noVisual
  + /(?=[^?]{1,260}\?+$)(?![\s\S]*?\b(?:each|add|explain|show|compare|both|trace|try|what if|different|instead|step|walk|change|examples?|vary|watch|then|twice|also|build|editable|make|include|demo)\b)/.source;
const returnValue = oneOutcome
  + /(?![\s\S]*?\bwhy\b)[\s\S]*?\b(?:what (?:does|did|will|would) .{1,50} (?:actually )?(?:return|print|output)|(?:what|which) (?:\w+ )?(?:do|did|will) (?:i|we) (?:actually )?get back)\?+$/.source;

// Asking why a concrete call or literal produced one observed output
// differs from tracing a sequence or investigating multiple outcomes.
const diagnosis = oneOutcome
  + /(?=[\s\S]*?(?:\b\w+\([^?\n]{0,80}\)|<\w+[^>\n]{0,60}>|["']\w+["']))/.source
  + /[\s\S]*?\bwhy (?:do|does|did) (?!.*\b(?:and (?:what|why|how)|but|while|if|can you)\b).{1,80} (?:give|return|print|say|submit|put|output|yield|produce|display)\b.{0,60}\?+$/.source;
// A fixed count or a convention can be the entire task even when the
// user describes a table or a drawing as context.
const factual = noNewView
  + /(?!.*\b(?:show|build|add|step|try|vary|change|compare|explain|walk|demonstrate|example|diagram|plot|draw|widget|slider|interactive|chart|let me|each|both|why)\b)/.source
  + /[^?\n]*\b(?:how many \w+ (?:does|would|will) .{1,40} (?:give me|produce|return)|(?:is|are) .{1,35} (?:measured|counted|indexed|numbered) (?:from|in|by|relative to) [^?]{1,65})\?$/.source;
const localFix = noVisual
  + /(?![\s\S]*?\b(?:show|want|try|instead|switch|vary|explain|example|walk|trace|each|both|compare|build|include|change|step|then|what if|make)\b)/.source
  + /[\s\S]*?\b(?:how (?:do|can) (?:i|we) just |does .{1,45} just (?:do|handle|fix|use) )/.source;
const briefExplanation = noNewView + /(?![\s\S]*?\b(?:show|make|build|draw|plot|chart|include|let me|interactive|give me|add)\b)[\s\S]*?/.source
  + directive + /in a (?:sentence|line) or two,? (?:why|what|how)\b[^?!.\n]{1,90}\?$/.source;

const noBlock = directive + /no (?:widgets?|interactive (?:example|block)s?)[.!?\s]*$/.source
  + '|' + /\bwithout (?:an? |the )?(?:widget|interactive (?:block|example))[.!?\s]*$/.source;

// A report can supply both the inputs and a constraint without asking
// "why". Use the same evidence as worked examples, before a display exists.
const scenario = /^(?![\s\S]*?\b(?:just|only|quick|without|give me|write|no|code|exact|don['’]?t need|one (?:word|line|sentence))\b)/.source
  + together(supplied, /\b(?:i|my|we|our|i['’]?m|i['’]?ve|we['’]?re)\b/,
    /\b(?:when|after|before|about|if|but|while|over|using|starting|every|until|between|has|got)\b/);

// An explanation can refer to a working example already on screen. With
// no controls to illustrate the process, select the existing worked mode.
const mechanism = '^(?![\\s\\S]*?' + limits.source + ')'
  + /(?!.*\b(?:i (?:want|need|would like) to|let (?:me|us)|interactive|on its own|in my head|command|snippet|why do we call)\b)/.source
  + /.*\b(?:how (?:does|do(?! (?:i|we)\b))|what (?:happens|changes)|why (?:do|does|would))\b/.source;

type Mode = {
  name: string;
  pattern: string;
  text: string;
  withoutControls?: string;
  renderedText?: string;
};

const modes: Mode[] = [
  {
    name: 'plain',
    pattern: [
      directive + /(?:no interactive (?:example|widget|block)s?|(?:(?:just|only) (?:the )?(?:number|answer|command|code|sentence|word|expression|title|count)|(?:text|prose|words|code|number|command|snippet|expression|digits?|answer|title) only|short answer|(?:one|two|a single|1|2) (?:short )?(?:sentences?|words?)|(?:one|a single|1) line)(?: in \w+| followed by the word \w+| only|,? please|,? no (?:diagram|example|visual)s?)?)[.!?\s]*$/.source,
      expectedValue, delimited, literal, wordsOnly, spoken, noBlock, codeOnly, oneOutput, delivery, returnValue, diagnosis, briefExplanation, localFix, factual,
    ].join('|'),
    text: 'Return only what was requested. Match length and separators exactly. No extra spaces, headings or widgets.',
  },
  {
    name: 'view',
    pattern: viewRequest([
      directive + /(?:(?:only|just) (?:the |a )?(?:(?:interactive|standalone|little) )?(?:widget|view|tool|chart|calculator|diagram|replay|table|checklist|block|test bench|model)|(?:a |the )?(?:widget|chart|diagram|table|replay) (?:alone|only|by itself))\b(?: please| for [^.!?\n]{1,40}|,? no (?:explanation|prose|text))?(?:[.!?](?:\s|$)|\s*$)/.source,
      standalone, artifact, standaloneInteraction,
    ].join('|')),
    text: 'Return one live answer-ui-v1 block with no surrounding words. Use the supplied values and make every requested interaction work.',
  },
  {
    name: 'jsx',
    pattern: '^' + together(/\b(?:jsx|tsx|react)\b/, /&&|<\w/),
    text: 'Give the finding then an interactive example for rendering behavior. In this block bare numeric zero disappears. To demonstrate zero wrap it in <text>. Use visible text inside boxes. For a local fix only, give code.',
  },
  {
    name: 'experiment',
    pattern: /\b(?:try (?:different|both|some)|(?:change|edit|move|adjust|vary|click|try|scrub|step|switch|slide|enter|keep)\b.{0,75}\b(?:and |to )see|(?:want|like|need) to (?:change|vary|try|test|adjust))\b/.source + '|' + requestControl.source,
    text: 'Give a brief answer outside the fence, THEN a working interactive example. Explain the rule the example demonstrates. Use only a block for an explicit standalone tool.',
  },
  {
    name: 'result',
    pattern: fixedResult + '|' + singleReading,
    text: 'For one value from fixed inputs, give the calculation, result and units in words. Include a working block after the answer only for a comparison, a changing process or a request to test assumptions.',
  },
  {
    name: 'worked',
    pattern: [worked, comparison, revision].join('|'),
    withoutControls: mechanism + '|' + scenario,
    text: 'Give a brief finding, THEN a working interactive block. Include both for analysis of supplied material. Let the reader change inputs or step through the cause. If only a tool or practice exercise is requested, return the block alone.',
  },
  {
    name: 'clarify',
    pattern: clarification,
    text: 'Answer in words for a fact, verdict, fix, conversion or one readout, even after a widget. For a calculation with several inputs, changed requirements or a request to explore, give the answer THEN a working interactive example.',
  },
  {
    name: 'measure',
    pattern: /\d *(?:px|vw|rem|cm|km|mph|kt|kg|lbs?|ft|knots?|gb|mb|ms|miles?|minutes?|hours?)\b|\b(?:calculat\w*|convert\w*|estim\w*|linear|per (?:day|second|minute|hour)|how (?:much|many|long|far|fast|soon))\b/.source,
    text: 'Give the result and units first. Then include a working block with editable inputs and recalculated results, even when the answer includes code. Use words alone for a single lookup or a substitution an existing control already covers.',
    renderedText: 'Give the result and units first. THEN show a working example with editable inputs for a calculation or changing conditions. Use words alone for a lookup, fixed conversion, literal output or one reading from existing controls.',
  },
  {
    name: 'demonstrate',
    pattern: /\b(?:show (?:me |us )?(?:how|why|what)|see (?:how|what happens)|in action|try it out|demonstrate)\b/.source,
    text: 'Answer, THEN demonstrate it with a working interactive block, even for a follow-up. Include both for explanations or changes. Use words alone for one fixed fact, literal output or confirmation.',
  },
  {
    name: 'explore',
    pattern: /\b(?:what if|what happens|what changes|how (?:does|do|would|can)|which|each of|option\w*|choos\w*|instead|compare|versus|vs|difference|trade.?offs?|step by step|walk (?:me )?through|trace|debug|diagnos\w*|doubled?|halved?|increase\w*|decrease\w*|grows?|vary|depends?|why|let me|replay|switch|better)\b|\d\D{1,100}\d|=>|\w\([^)]{0,80}\)/.source,
    text: 'Give a short answer THEN a working interactive block. Include both when explaining a mechanism, diagnosing supplied code or data, or changing a rule. Use words alone for a fact, a local fix, a single readout or requested copy.',
  },
  {
    name: 'direct',
    pattern: /^(?!.*\b(?:why|how|should|worth|instead|per|total|another|each|adjust|try|set|keep|chang\w*|watch|show|add|move|make|build|draw|want|need|can i|can we|let me|new|also|start|switch|test|different|chart|plot|edit|interactive|both|sample|graph|diagram|practice|replay|widget|tool|steps?|table)\b)[^\n]{1,86}$/.source,
    text: 'For a fact, confirmation, small fix, single result or finished copy, answer directly in words. For a process, choice or change of requirements, give the finding THEN a working interactive block.',
  },
  {
    name: 'auto',
    pattern: '',
    text: 'For a lookup, definition, small fix, finished copy or quick substitution, answer in words. A standalone tool or practice needs only the block. For everything else, give a brief answer THEN an interactive block. Include it for explanations, calculations and decisions, including follow-ups that change a constraint.',
  },
];

// Explicit follow-up instructions and readouts still take precedence over
// a new calculation or a worked example.
function constraints<T extends FollowUpRule>(rules: T[]) {
  return rules.filter(rule => ['plain', 'view', 'experiment'].includes(rule.to))
    .map(rule => ({ ...rule, from: ['infer', 'worked', 'measure'] }));
}

const standaloneTool = 'For a standalone tool or exercise, output ONLY a ```answer-ui-v1 block.';
const demonstrate = 'Give a finding in Markdown THEN a working ```answer-ui-v1 block. Include both. ' + standaloneTool;
const infer = 'For analysis, calculations, decisions and changed conditions, give a finding THEN a working ```answer-ui-v1 block. Use words alone for one reading, definitions, small fixes or final copy. For code to copy, use only a language fence. ' + standaloneTool;
function modelGuidance(text: string) {
  return {
    text: 'Choose from the latest request. ' + text,
    renderedText: 'Use existing controls for one reading. ' + text,
  };
}

const modelIntent = {
  end: 'Build each example around a control that visibly changes the result. For code, step through events with player or choice. Keep controls in useState. ' + componentRules,
  // Swap the existing demonstration. Only the selected body reaches the model.
  example,
  examples: {
    encoding: '  return <unicode original="ñ" limit={4} />',
    kinematics: '  return <motion mode="position" points={[[0,1],[2,5],[4,3]]} />',
  } as Record<string, string>,
  modes: [
    ...modes.filter(m => ['plain', 'view', 'jsx', 'experiment', 'worked', 'measure'].includes(m.name))
      .map(m => {
        if (m.name === 'view') return { ...m, text: 'Start with ```answer-ui-v1 and end with ```, no surrounding words. Use the supplied values and working controls.' };
        if (m.name === 'experiment') return { ...m, text: demonstrate };
        if (m.name === 'worked') return { ...m, ...modelGuidance(demonstrate) };
        if (m.name === 'measure') return {
          ...m, ...modelGuidance(demonstrate + ' For one fixed substitution, give just the result.'),
        };
        return m;
      }),
    { name: 'infer', pattern: '', ...modelGuidance(infer) },
  ],
  followUp: {
    reset: followUp.reset,
    rules: constraints(followUp.rules),
    renderedRules: constraints(followUp.renderedRules ?? []),
  },
};

// The answer call chooses the format. Keep this contract independent of the
// language patterns, topic examples and previous-turn modes above.
const agentIntent = {
  end: 'In a block, start at the user’s case. Keep controls in useState. Each control must visibly change a result. ' + componentRules,
  guidance: {
    defer: "For a question about how something works, a comparison or a decision, give the finding in words, then a working ```answer-ui-v1 block that lets the reader test it. Do this even if they didn't ask for a widget. Use words alone for one result, a definition, a small fix or final copy. Give code to copy in a language fence. For a standalone tool, give only the block. Respect the latest output limits.",
    prose: 'Answer directly in Markdown without an interactive block.',
    'prose+block': 'Give a brief answer in Markdown followed by a working ```answer-ui-v1 block.',
    block: 'Return only a working ```answer-ui-v1 block without surrounding words.',
  },
};

export const capabilityCatalog = {
  version: 1, start, core, groups, end, modes, followUp, modelIntent, agentIntent, semantic: semanticPolicy,
};

const kinds = new Set<AnswerUiControlKind>(['number', 'toggle', 'choice', 'text', 'action', 'drag', 'scrub']);

// Require a recognized inventory for the reply identified by the caller.
function inventory({ previousBlock, previousMessage, rendered }: AnswerUiSelection) {
  if (previousBlock !== true || typeof previousMessage !== 'string' || !previousMessage ||
      !rendered || rendered.message !== previousMessage || typeof rendered.changed !== 'boolean') return;
  const { controls } = rendered;
  if (!Array.isArray(controls) || !controls.length || controls.length > kinds.size ||
      new Set(controls).size !== controls.length) return;
  for (const kind of controls) if (!kinds.has(kind)) return;
  return rendered;
}

export function selectRule(
  questions: readonly string[],
  catalog = capabilityCatalog,
  context: AnswerUiSelection = {}
) {
  const model = context.intent === 'model' ? catalog.modelIntent : undefined;
  const policy: Pick<typeof catalog, 'modes' | 'followUp' | 'end'> = model ?? catalog;
  // Clip before lowercasing and match the Python catalog's ASCII whitespace.
  // Preserve tabs and newlines, which can be significant in a pasted sample.
  const recent = questions.slice(-3).map(q => Array.from(q.slice(-16384))
    .slice(-8192).join('').toLowerCase().replace(/[^\S \t\n\r\f\v]/gu, ' '));
  const current = recent.at(-1)?.trim();
  if (!current) return;
  const follow = policy.followUp;
  if (follow && recent.length > 1) {
    const reset = new RegExp(follow.reset, 'u');
    for (let i = recent.length - 1; i > 0; i--) {
      if (!reset.test(recent[i].trim())) continue;
      recent.splice(0, i);
      break;
    }
  }
  const previous = recent.at(-2)?.trim();
  const live = previous ? inventory(context) : undefined;
  const base = policy.modes.find(m =>
    new RegExp(m.pattern, 'u').test(current) ||
    (!live && m.withoutControls && new RegExp(m.withoutControls, 'u').test(current))
  );
  if (!base) return;
  let mode = base;
  if (follow && previous) {
    const matches = (r: FollowUpRule) => r.from.includes(base.name) &&
      (!r.afterBlock || context.previousBlock === true) &&
      new RegExp(r.current, 'u').test(current) &&
      (!r.previous || new RegExp(r.previous, 'u').test(previous));
    const specific = live && follow.renderedRules?.find(r =>
      (r.rendered === 'controls' || (r.rendered === 'changed' ? live.changed : live.controls.includes(r.rendered))) &&
      matches(r)
    );
    const rule = specific ?? follow.rules.find(matches);
    if (rule) mode = policy.modes.find(m => m.name === rule.to) ?? base;
  }
  const text = live && mode.name !== 'plain' && mode.renderedText ? mode.renderedText : mode.text;
  return { name: mode.name, text, topics: recent.join('\n') };
}

export function selectInstructions(
  questions: readonly string[],
  catalog = capabilityCatalog,
  context: AnswerUiSelection = {}
) {
  if (context.intent === 'agent') {
    const presentation = context.presentation === 'rules'
      ? () => selectRule(questions, catalog, context)?.text : undefined;
    return agentPlan(context, catalog, presentation).instructions;
  }
  const rule = selectRule(questions, catalog, context);
  if (!rule) return messageProfile;
  if (rule.name === 'plain') return [catalog.start, rule.text].join('\n\n');
  const model = context.intent === 'model' ? catalog.modelIntent : undefined;
  const { topics } = rule;
  const tools = catalog.groups.filter(g => new RegExp(g.pattern, 'u').test(topics));
  const [sample, other] = tools.map(g => model?.examples?.[g.name]).filter(Boolean);
  const instructions = model && sample && !other
    ? catalog.core.replace(model.example, () => sample)
    : catalog.core;
  return [catalog.start, instructions, ...tools.map(g => g.text), (model ?? catalog).end, rule.text].join('\n\n');
}
