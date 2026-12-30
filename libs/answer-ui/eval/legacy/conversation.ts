import type { AnswerUiControlKind } from '../../src/settings';

// Routing data is exported with the catalog. A rule may switch one existing
// instruction, never interpolate an earlier answer or a user-supplied value.
const flexible = ['worked', 'explore', 'demonstrate', 'measure', 'direct', 'clarify', 'auto'];
const shortEdit = /^(?!.*\b(?:why|how|explain|compare|show|give|tell|write|return|interactive|let me|slider|replay|diagram|chart|widget|tool|graph|plot|table|just|code|snippet|expression|sql|only|what|which|is it|does|should|would)\b)(?=.{1,110}$)(?:(?:ok(?:ay)?|thanks)[, ]+)?(?:actually|sorry|correction|scratch that|now|instead|try|use|make|set|add|put|switch|move|replace|take|change|swap|remove|keep|redo|open|close|and (?:with|at|for)|[^?.!]{1,45} (?:starts?|stays?|as well|too))\b/.source;
const live = /\b(?:interactive|hands.on|widget|slider|diagram|demo|simulate|calculator|simulation|graph|plot|replay|chart|visual|tool|editable|toggle|let (?:me|us)|can (?:i|we) (?:vary|move|try|change|adjust|pick))\b/;

// A request for an artifact alone also supplies the format for a later
// edit. Exclude requests to interpret it or to supply a second answer.
const singleTask = /^(?![\s\S]*?\b(?:explain|tell me|walk me through|no (?:graph|chart|plot|table)|(?:and|also) (?:give|describe|list|write|why|how|what|when|where|which)|should i|(?:why|how) (?:do|does|is|can|should))\b)/.source
  + /(?![\s\S]*?\b(?:using|in|with|need|want|give me) (?:the |a )?(?:\w+ )?(?:code|script|markup)\b)/.source
  + /(?![\s\S]*?[.?!][ \t\n]+(?:give(?! (?:me )?(?:just|only)\b)|list|describe|write|what|when|where|which|why|how)\b)/.source;
const chartRequest = /(?:^|[.!?:,;\n][ \t]*)(?:can|could|would) you (?:just )?(?:(?:chart|graph|plot) (?!(?:how|when|why|what|where|which)\b)|(?:make|give me) a (?:histogram|grid)(?=$|[.?!,]| (?:with|of|for)\b))/.source;

export function viewRequest(pattern: string) {
  return singleTask + '[\\s\\S]*?(?:' + pattern + '|' + chartRequest + ')';
}

const alone = /\b(?:stand[ -]?alone|on its own|by itself|no (?:prose|explanation|text)|(?:tool|chart|view|diagram|block|widget|replay) only|(?:just|only) (?:the |a )?(?:\w+ ){0,2}(?:tool|chart|view|diagram|block|widget|replay|plot|table|comparison)s?)\b/.source;

const active = /\b(?:(?:where|so) (?:i|we) can (?:drag|adjust|scrub|toggle|slide|step through|experiment with|vary)|let (?:me|us) (?:drag|slide|swap|step|vary|adjust|change|compare|scrub|watch|hide|flip|switch|pick|move|test|run|turn|toggle|choose|try)|can (?:you|i|we) (?:swap|slide|scroll|move|toggle|step|change|hide|flip|switch)|(?:add|with|using) (?:a |the |another |a separate )?(?:control|slider|switch|toggle|button)|side.by.side)\b/.source;
const exclusive = /\b(?:stand[ -]?alone|on its own|by itself|only|no (?:prose|explanation|text)|just (?:a |the )?)\b/.source;

// A short verdict or code handoff can refer to the displayed example.
// Asking to change it or compare another case still needs its controls.
const verdict = /\b(?:can (?:i|we) (?:at least |still )?(?:say|assume|conclude|infer|call|report)|(?:is|was) (?:it|that|this) (?:wrong|true|false|fair|accurate|misleading)|still possible|would that change|does (?:the |that |this )(?:\w+ ){0,3}change(?=\?$)|do i just|why do (?:we|they) call|no (?:formula|equation)s?)\b/;
const copy = /^(?:please )?(?:give|send|write|return)(?: me)? (?:the |that |a |an )?(?:sql|code|command|snippet|expression|function|query|line|helper)\b/;
const readout = /^(?=.{1,160}$)(?!.*\b(?:compare|show|build|make|fix|how do i|control|change the|update|table|examples?|draw|sketch|animate|visuali[sz]e|trace|step|add (?:a|another)|move|drag|slide|edit|try|also|another|different)\b)/.source
  + '(?!.*' + live.source + ')(?:.*' + verdict.source + '|' + copy.source + ')';

// A new point on an existing scale can use the same controls. Require a
// unit and a question, and leave requests to extend the scale alone.
const onePoint = /^(?=.{1,80}\?$)(?!.*\b(?:compare|change|show|chart|graph|diagram|plot|slider|interactive|example|tool|widget|instead|extra|more|less|fewer|another|double)\b)/.source
  + /(?:and |what about |how about )?(?:at |for |with )?-?\d+(?:\.\d+)? *(?:[a-z]+|%|°)(?: (?:along|from|into|in|at|on|through|using|with) [^\d?!]{1,50})?\?$/.source;

// Look for an operation on the previous example. A question beginning
// with "how do I" can also be a lookup, so require the operation itself.
const apply = /\b(?:(?:how (?:do|can|would|should)|can(?:['’]?t)?) (?:i|we) (?:fix|apply|adapt|extend|put|use|run|turn .{1,40} into)|can you (?:adapt|turn|write .{1,40} as)|what does .{0,35} look like)\b/;
const revise = /\b(?:doubl\w*|halv\w*|(?:keeping|using|set) \d|switch to|change .{1,20} to|(?:now |then )?(?:pop|push|insert|delete|remove) (?:twice|again|\d+)|(?:the|a) \w+ version of that)\b/;
const alternative = /^(?:ok(?:ay)?[, ]+)?and (?:in|with|above|below|at|\d+)\b/;
const continuation = /^(?=.{1,200}$)(?!.*\b(?:only|(?<!do i )just|short answer|one (?:word|line|sentence)|no (?:diagram|example|demo|explanation)|comment|plain text|without (?:a |the )?widget|by itself|on its own|what (?:is|was) the)\b)/.source
  + '(?:' + alternative.source + '|.*(?:' + apply.source + '|' + revise.source + '))';

export interface FollowUpRule {
  from: string[];
  to: string;
  current: string;
  previous?: string;
  afterBlock?: boolean;
}

export interface FollowUp {
  reset: string;
  rules: FollowUpRule[];
  // Older readers ignore this list instead of treating a rule that needs
  // a rendered control as an unconditional text match.
  renderedRules?: (FollowUpRule & { rendered: 'controls' | 'changed' | AnswerUiControlKind })[];
}

const reading = [...flexible, 'result'];
// Check what the reader asks about a reported setting. A new constraint,
// comparison or operation can still need its own example.
export const noNewView = /^(?![\s\S]*?\b(?:editable|visuali[sz]e|(?:get|have|want|need|with|include|give me|make|create|add) (?:an? |the )?(?:\w+ ){0,2}(?:calculator|widget|animation|table|slider|toggle|checkbox|control|graph|diagram))\b)/.source;
const resultQuestion = noNewView + /(?=.{1,190}\?$)(?!.*\b(?:show|draw|make (?:me|an?|it)|add|compare|both|different|better|prefer|interactive|example|demo|let me|try|vary|plot|chart|diagram|replay|animate|simulate|step through|trace|visuali[sz]e|build|what if|how (?:do|can|should) i|suppose|assuming|cost|per)\b)/.source;
const oneReading = resultQuestion + /(?!.*\b(?:change|another|instead)\b)/.source;
// Substituting one input can still ask for a literal result. Require
// the question to end in a readout and leave control edits available.
const substitution = resultQuestion
  + /(?!.*\b(?:why|explain|update|extend|controls?|slider|switch|toggle|graph|table|step)\b)/.source
  + /[^?]*\b(?:i|we) (?:\w+ ){1,6}(?:to|at|with) (?:another )?[+-]?\d[^?]{0,42}[.,] what (?:does|will|would|did) .{1,45} (?:measure|read|return|output|print)(?: now| this time)?\?$/.source;
const observed = /\b(?:i (?:(?:just |already )?(?:moved|nudged|adjusted|set|picked|chose|entered|typed|pasted|replaced|increased|decreased|clicked|switched|dragged|selected|changed|turned|slid|pressed|got)|did [+-]?\d)|i['’](?:m at|ve (?:set|got|moved|changed|picked|switched|selected|entered|adjusted))|after .{1,24} (?:clicks|steps|moves|presses))\b/;
const aboutResult = /\b(?:is|are|was|were|does|did|should|has|have|why|what|which|where|how (?:many|much|far))\b[^?]{1,82}\?$/;
const observation = '.*' + observed.source + '.{1,100}?' + aboutResult.source;
// With a fresh edit the whole question can be just "And now?". A
// trailing condition or request for another example changes the task.
const shortReading = /^(?:(?:and |what about |how about )now|what (?:do|did) i get|what does (?:it|that|this) show|what(?:['’]s| is) (?:my|the) (?:new|current) (?:total|value|count|result)|how (?:many|much) (?:are|is) left)\?$/;
const afterNavigation = oneReading
  + /(?!.*\b(?:if|would|explain|walk me through)\b)/.source
  + /.*\b(?:hit|tapped|stepped|advanced|went back|rewound|skipped|switched|turned|selected|pressed|clicked)\b[^?]{0,85}[.!]\s+(?:what|which)\b[^?]{1,75}\?$/.source;
const changedReading = /\b(?:what (?:does|did|would) (?:that|this|it) (?:give|mean|tell|leave)|where (?:did|does) that (?:put|leave)|why (?:did|has) .{1,45} (?:jump|drop|stop|move|turn|disappear|stay|go|become)|what(?:['’]s| is) .{0,45}now|at (?:my|these|those|the current) settings)\b/;
const numericReading = /\b(?:(?:what|which) (?:(?:is|are) )?(?:\w+ ){0,2}(?:totals?|numbers?|values?|results?|height|width|size|distance|speed|counts?|outputs?)|how (?:many|much|far|long|high|wide|fast))\b[^?]{0,75}\b(?:at|for|with|when|after|now|here|there)\b/;
const exactReading = /\bwhat(?:['’]s| is) (?:the|my) (?:\w+ ){0,2}(?:value|area|size|distance|speed|total|count|result|length|amount),? exactly\?$/;
const readAtSetting = /(?=.*(?:\d|\b(?:old|original|current|same|previous|last|selected|those|these)\b))/.source
  + /.*\b(?:how (?:many|long|far|wide|fast|high)|what (?:time|number|value|colour|color|total|count|size|output|result)|which (?:one|item|row|option|value))\b[^?]{0,70}\?$/.source;
// A missing item or a point in a running example can refer to the
// display without the reader describing a particular control gesture.
const missingItem = /.*\b(?:why (?:did|does|is|was)n['’]?t (?:it|this|that|the \w+) |why did (?:it|that|this) (?:skip|ignore|exclude|omit) )[^?]{1,60}\?$/.source;
const pointReading = /.*\b(?:what (?:\w+ ){1,2}should (?:i|we) (?:see|read|get)|(?:at|after|by) (?:\w+ )?\d+(?:\.\d+)?(?: ?\w+)?,? which [^?]{1,52})\?$/.source;
const newScenario = /^(?!.*\b(?:just the|code only|short answer|one (?:line|word|sentence)|what (?:is|was) the|by itself|on its own|only the|how many)\b)/.source
  + /(?:(?=.*\d).{0,85}\b(?:call it|suppose|say (?:it|we|there|i)|assume|now (?:it|we|there)|next (?:time|week|month|year)|i (?:also|actually) have)\b|.*\b(?:can|could) (?:i|we|you) (?:try|toggle|swap|simulate|model|handle|extend|test|apply|run) (?:it |that |this |the |a |an |both |each |with |without ))/.source;
const extendControls = /^(?!.*\b(?:only|just|without|no|plain text|instead of|alone|by itself|on its own|standalone|code|snippet)\b).*\b(?:(?:add|include|give me|put in) (?:a |an |another |one |the )?(?:\w+ ){0,2}(?:toggle|switch|slider|control|input field|checkbox|button|selector|option|stepper|handle)|(?:keep|put|show|see|view) .{1,50}side by side)\b/;

export const followUp: FollowUp = {
  reset: /^(?:(?:ok(?:ay)?|thanks)[,.! ]+)?(?:new (?:topic|question|subject)|different (?:topic|question|subject)|unrelated|switching (?:gears|topics)|forget (?:that|the above)|start over)\b/.source,
  renderedRules: [
    { from: reading, to: 'plain', rendered: 'controls', current: oneReading + '(?:' + observation + '|' + missingItem + ')|' + substitution },
    { from: reading, to: 'plain', rendered: 'number', current: oneReading + '(?:' + readAtSetting + '|' + pointReading + ')' },
    { from: reading, to: 'worked', rendered: 'controls',
      current: /^(?!.*\b(?:only|just|without|no example)\b).*\b(?:what i set|keeping .{1,35}(?:setting|value)|at (?:that|this|my) (?:rate|setting|speed))\b.*\b(?:per|cost|price|bill|budget|over|if)\b/.source },
    { from: reading, to: 'plain', rendered: 'controls',
      current: /^(?!.*\b(?:compare|show|let me|add|demo|example|update|try|vary)\b).*\b(?:how (?:big|small|high|large|long|low|far) can .{1,55} before|does (?:this|that) (?:scale|blow up|cost (?:memory|time))|why .{1,60} in the (?:drawing|example|plot|diagram))\b/.source },
    { from: flexible, to: 'worked', rendered: 'controls', current: extendControls.source },
    { from: reading, to: 'plain', rendered: 'changed',
      current: [shortReading.source, afterNavigation, oneReading + '.*' + changedReading.source].join('|') },
    { from: reading, to: 'plain', rendered: 'number', current: oneReading + '.*(?:' + numericReading.source + '|' + exactReading.source + ')' },
    { from: flexible, to: 'result', rendered: 'number', current: onePoint },
    { from: flexible, to: 'plain', rendered: 'choice', current: oneReading + /.*\b(?:which|what) .{0,30}(?:selected|did i (?:pick|choose))\?/.source },
    { from: flexible, to: 'plain', rendered: 'toggle', current: oneReading + /.*\b(?:on or off|is .{1,35} (?:checked|enabled|ticked)(?: now)?)\?/.source },
    { from: flexible, to: 'plain', rendered: 'text', current: oneReading + /.*\bwhat (?:did i (?:type|enter|paste)|is in the (?:box|field))\?/.source },
    { from: flexible, to: 'plain', rendered: 'drag', current: oneReading + /.*\bwhere (?:is|did) .{1,35} (?:now|land|end up)\?/.source },
    { from: flexible, to: 'plain', rendered: 'scrub', current: oneReading + /.*\b(?:which|what) (?:step|frame|line) (?:am i|are we) on\?/.source },
  ],
  rules: [
    {
      from: flexible, to: 'view',
      current: singleTask + /(?=.*\b(?:give|make|need|want|like|just|can i (?:get|have))\b)(?=.*\b(?:interactive|live|working|editable|widget|chart|diagram|calculator|tool|replay|plot|slider|checklist|visual|scrub|drag)\b).*\b(?:on its own|by itself|without (?:any )?(?:explanation|prose))\b/.source,
    },
    {
      from: flexible, to: 'experiment',
      current: '^(?!.*' + exclusive + ')(?=.*' + active + ')',
    },
    // A correction updates the thing the reader was making. Keep an explicit
    // delivery format only for that edit, never for a new question.
    { from: flexible, to: 'view', current: shortEdit, previous: viewRequest(alone), afterBlock: true },
    { from: flexible, to: 'worked', current: shortEdit, previous: live.source },
    {
      from: flexible, to: 'plain', current: shortEdit,
      previous: /\b(?:label(?:s|ing)?|fixtures?|for (?:an? |the |my )?(?:\w+ )?answer key|expected (?:result|output)|expected-output|one (?:line|word|number)|just (?:the(?! same)|one)|single (?:value|number|line)|how (?:many|much)|what(?:['’]s| is) the (?:total|result|value)|for (?:the|my) (?:table|sheet|notes))\b/.source,
    },
    {
      from: flexible, to: 'plain', afterBlock: true,
      current: /^(?!.*\b(?:make|compare|let me|set up|add|switch|try|slider|edit|show|change the|update|also|interactive|each step)\b)(?:(?:what|which) exact\b.{1,85}|is that why\b.{1,95}|(?:so |and |if |what |would |can i |how |could ).{0,85}\b(?:still|already|original|each|right|in (?:its|those) units)\b.{0,50})\?(?: give (?:it|that) as [^?]{1,85})?$/.source,
    },
    {
      from: flexible, to: 'plain',
      current: /\b(?:both (?:figures|values|numbers)|one (?:value|number|result)) for (?:the |my )?(?:table|spreadsheet|sheet|fixture)\b/.source,
    },
    // A readout should not replace a working example. Matching a question
    // about a particular value needs evidence of a previous block.
    {
      from: flexible, to: 'plain', afterBlock: true,
      current: /^(?!.*\b(?:show|explain|why|compare|diagram|change|vary|build|another|interactive|replay|different|let me|doubl\w*|halv\w*|increas\w*|decreas\w*|\d+:\d+)\b)(?:.{0,110}\b(?:right|correct|unchanged|still (?:true|the same))\?|(?:what (?:is|was|does)|what['’]s|how (?:much|many|long))\b.{0,60}\b(?:that (?:value|number|point)|read|say|result|readout|current|original|exact|at \d)\b.{0,40}\?)$/.source,
    },
    {
      from: ['auto', 'measure', 'direct', 'explore', 'demonstrate'], to: 'plain', afterBlock: true,
      current: /^(?!.*\b(?:show|build|compare|add|let me|live|working|space to|table|tool|widget|another|vary|slider|also|interactive)\b)(?=.*\b(?:just(?! the same)|only|nothing else)\b)(?=.*\b(?:sentence|word|number|line|expression|text|answer|snippet|function|query|copy|command|words|code|syntax|formula)\b).{1,240}$/.source,
    },
    { from: flexible, to: 'plain', current: readout, afterBlock: true },
    {
      from: flexible, to: 'result', current: onePoint, afterBlock: true,
      previous: /\b(?:slider|drag|slide|move|pick|vary|adjust|scrub|select|tune|dial|change|switch|toggle|set|input|enter|choose)\b/.source,
    },
    { from: ['direct', 'clarify', 'explore', 'demonstrate', 'auto'], to: 'worked', current: newScenario },
    { from: flexible, to: 'worked', current: continuation, afterBlock: true },
    // Short follow-ups can ask about the effect of a new alternative.
    // A verdict on the displayed result has already taken precedence.
    {
      from: ['direct', 'clarify'], to: 'worked',
      current: /^(?!.*\b(?:only|just the|already|still|now|exact|yes or no|no (?:example|demo|widget)s?)\b)/.source
        + '(?:' + [
          /.*\b(?:does|would) (?!it |that |this |the |my |our )(?:[\w-]+ ){2,6}(?:do|give(?: me)?|produce|return) the same \w+/,
          /.*\b\w+er than .{1,45}\bor\b/,
          /(?:and )?how much (?:\w+er\b.{1,50}\bneed|.{1,50}\badd (?:on|to))/,
        ].map(signal => signal.source).join('|') + ')\\b',
    },
    // A second clause can supply a constraint. Preserve requests for a
    // verdict, a literal output or a copyable artifact.
    {
      from: ['auto'], to: 'worked',
      current: /^(?!.*\b(?:only|just|without|already|exact|right|no|write|give me|command|answer|result|output|copy|value|comment|snippet)\b)/.source
        + /(?=.{60,}$)(?=.*[.!?]\s+(?!(?:is|are|does|do|did|can|will|would|should|has|have)\b)\S).*\b(?:add|keep|show|draw|use|see|each|if)\b/.source,
    },
    // Keep explanations of a visible mechanism with the existing controls.
    // Other exploratory follow-ups can make a new case worth trying.
    {
      from: ['explore'], to: 'demonstrate',
      current: /^(?!how (?:do|does) .{1,60} work\??$)(?![\s\S]*?\b(?:just|only|short answer|exact|difference|how do i (?:get|see|check|know)|(?:a|the) (?:fix|command|snippet))\b)/.source,
    },
  ],
};
