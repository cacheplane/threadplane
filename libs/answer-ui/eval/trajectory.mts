/** Offline integration replay. The writer sees the conversation and prepared
 * instructions only. Never pass these fixtures to a live model. */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { createAnswerUi, type PreparedAnswerUi } from '../../middleware/src/answer-ui/index.js';
import { answerUiNode } from '../../middleware/src/langgraph/answer-ui.js';
import { agentCatalog } from '../server/agent-catalog.js';
import { compileMessage } from '../src/compiler-api.js';
import { describeAnswers, type ReplyReport } from './describe.mts';
import { compareTurn, contentOf } from './golden.mts';
import { isHeld, type MatrixTurn } from './matrix.mts';
import { scripts } from './open-replies.mts';
import { createControlAgent } from './control-agent.mts';

const text = z.string().trim().min(1);
const action = z.strictObject({
  control: text, from: z.number(), to: z.number(), metric: text, before: text, after: text,
});
const thread = z.strictObject({
  id: text, review: text,
  turns: z.array(z.strictObject({
    say: text,
    source: z.enum(['plan', 'tool', 'default', 'core']),
    selection: z.array(text),
    format: z.enum(['prose', 'prose+block', 'block']),
    exactText: text.optional(),
    element: text.optional(),
    mustBeTrue: z.array(action).default([]),
  })).length(3),
});
const fixture = new URL('../../../fixtures/generative-ui/answer-ui-open-threads.json', import.meta.url);
const system = 'Answer the latest question about this example.';
const catalogDigest = '6d6aa5164fd5b860e0ee2f25e7ada50fd76f607003d7b338a3cb363dbcc6b5fd';

// Freeze expectations before executing any scripted call. Targets and scripts
// are independent inputs. Components come from the source catalog, not the
// middleware's generated copy or the old subject mapping.
export function manifest(only?: string) {
  const threads = z.array(thread).length(12).parse(JSON.parse(readFileSync(fixture, 'utf8')));
  if (new Set(threads.map(t => t.id)).size !== threads.length || threads.some(t => isHeld(t.id)))
    throw Error('Expected distinct open threads');
  const panel = threads.filter(t => only === undefined || t.id === only);
  if (!panel.length) throw Error('Unknown open case: ' + only);
  return panel.flatMap(({ id, turns, review }) => turns.map((t, i) => {
    const turn = i + 1;
    const key = id + '.' + turn;
    const fragments = t.selection.map(name => agentCatalog.groups.find(g => g.id === name)?.text);
    if (fragments.includes(undefined) || new Set(t.selection).size !== t.selection.length ||
        (t.format === 'prose') !== !t.mustBeTrue.length || (t.format === 'block') !== !t.exactText)
      throw Error('Invalid expectations for ' + key);
    return {
      ...t, key, id, turn, review, attempt: 1, calls: 1,
      prompt: [system, agentCatalog.core,
        agentCatalog.controls.format + ' ' + agentCatalog.controls.limits,
        ...fragments].join('\n\n'),
    };
  }));
}

type Expected = ReturnType<typeof manifest>[number];
type Path = 'node' | 'agent';
interface Observation {
  key: string;
  attempt: number;
  calls: number;
  plannerCalls: number;
  prompt?: string;
  requested?: string[];
  diagnostics?: PreparedAnswerUi['diagnostics'];
  compiler?: 'pass' | 'failed';
  reply?: ReplyReport;
  error?: string;
}

/** Real middleware with scripted app callbacks. Neither callback reads the rubric. */
export async function replay(expected: Expected[], cases = scripts, path: Path = 'node') {
  const rows: Observation[] = [];
  const histories = new Map<string, BaseMessage[]>();
  for (const { id, key, turn, say } of expected) {
    const sample = cases[id]?.[turn - 1];
    const history = histories.get(id) ?? [];
    if (!sample || history.length !== (turn - 1) * 2) continue;
    const { plan, tool, defaults } = sample;
    const row: Observation = {
      key, attempt: 1, calls: 0, plannerCalls: 0, requested: plan ?? (tool ? [tool] : defaults ?? []),
    };
    rows.push(row);
    const messages = [...history, new HumanMessage({ id: key + '-user', content: say })];
    const ui = createAnswerUi({ defaultCapabilities: defaults });
    const toolSelections = tool ? [{ capabilities: [tool] }] : [];
    function checkHistory(input: BaseMessage[]) {
      if (input[0]?.type !== 'system' || input.length !== messages.length + 1 ||
          messages.some((message, i) => input[i + 1] !== message))
        throw Error('Conversation history changed');
    }
    async function invoke(input: BaseMessage[]) {
      row.calls++;
      checkHistory(input);
      row.prompt = input[0].text;
      return new AIMessage({ id: key, content: sample.text });
    }
    function compile(text: string) {
      row.compiler = 'failed';
      compileMessage(text);
      row.compiler = 'pass';
    }
    try {
      let answer: AIMessage;
      if (path === 'agent') {
        const agent = await createControlAgent(ui);
        answer = await agent({
          messages: [new SystemMessage(system), ...messages], toolSelections,
          async plan(input) {
            row.plannerCalls++;
            checkHistory(input);
            return { subject: 'example', answerUi: plan ? { capabilities: plan } : null, benefit: null };
          },
          async write(input, business, diagnostics) {
            if (business?.subject !== 'example' || diagnostics.presentation.controlContext !== 'absent')
              throw Error('Unexpected planning or control context');
            row.diagnostics = diagnostics;
            return invoke(input);
          },
        });
        compile(answer.text);
      } else {
        const node = answerUiNode({ invoke }, {
          system, ui, compile,
          selection: () => plan && { capabilities: plan },
          toolSelections: () => toolSelections,
          onPrepare: diagnostics => { row.diagnostics = diagnostics; },
        });
        const result = await node({ messages }, {});
        if (result.messages.length !== 1) throw Error('Unexpected message count');
        answer = result.messages[0];
      }
      if (answer.id !== key) throw Error('Unexpected answer ID');
      histories.set(id, [...messages, answer]);
      const [report] = await describeAnswers([{
        id, domain: 'open', need: '', turns: [say],
        replies: [{ question: say, text: answer.text, marks: [], ms: 0 }],
      }]);
      row.reply = { ...report, turn };
    } catch (e) {
      row.error = e instanceof Error ? e.message : 'replay failed';
    }
  }
  return rows;
}

// compareTurn handles syntax, format, exact prose and general edits. Every
// required effect must also match the named field, starting value and result.
function target(t: Expected): MatrixTurn {
  const interactions = t.mustBeTrue.map(a => a.control);
  return {
    say: t.say, intent: t.say, dependsOn: [],
    ideal: {
      format: t.format, exactText: t.exactText, interactions,
      defaults: t.mustBeTrue.map(a => a.control + '=' + a.from).join(', '),
      mustBeTrue: t.mustBeTrue.map(a => a.metric + '=' + a.after),
      elements: t.element ? [{ kind: t.element, purpose: t.review }] : [],
      why: t.review, layout: t.format,
    },
  };
}

function checkAction(reply: ReplyReport, a: z.infer<typeof action>) {
  const block = reply.blocks[0];
  const field = (lines: string[], value: number) =>
    lines.filter(s => s.trim().startsWith('slider "' + a.control + '" = ' + value + ' [')).length === 1;
  const result = (lines: string[], value: string) =>
    lines.filter(s => s.trim() === 'metric "' + a.metric + '" = "' + value + '"').length === 1;
  if (!block || !field(block.outline, a.from)) return 'initial value';
  if (!result(block.outline, a.before)) return 'initial result';
  const edits = block.probes.filter(p => p.did === a.control + ' → ' + a.to);
  const [probe] = edits;
  if (edits.length !== 1 || probe.refused || !field(probe.now, a.to)) return 'edit';
  if (!probe.outputChanged || !result(probe.now, a.after)) return 'result';
  return undefined;
}

/** Accept exactly one of the listed normalized offers, including an empty offer. */
export function matchesSelection(allowed: string[][], offered?: readonly string[]) {
  return allowed.some(target => isDeepStrictEqual(target, offered));
}

export function score(expected: Expected[], rows: Observation[], path: Path = 'node') {
  if (!expected.length) throw Error('Empty manifest');
  const matches = new Map<string, Observation>();
  for (const row of rows) {
    if (!expected.some(t => t.key === row.key && t.attempt === row.attempt)) throw Error('Unexpected result');
    if (matches.has(row.key)) throw Error('Duplicate sample for ' + row.key);
    matches.set(row.key, row);
  }
  return expected.map(t => {
    const row = matches.get(t.key);
    const diagnostics = row?.diagnostics;
    const reply = row?.reply;
    const failures: string[] = [];
    const actions: string[] = [];
    if (!row) failures.push('missing sample');
    else {
      if (row.error) failures.push(row.error);
      if (row.compiler !== 'pass') failures.push('compiler');
      if (row.calls !== t.calls || row.plannerCalls !== Number(path === 'agent') ||
          diagnostics?.selectionCalls !== 0) failures.push('calls');
      if (diagnostics?.source !== t.source || diagnostics?.rejections.length ||
          !matchesSelection([t.selection], row.requested) ||
          !matchesSelection([t.selection], diagnostics?.capabilities)) failures.push('selection');
      if (row.prompt !== t.prompt) failures.push('prompt');
      if (diagnostics?.digest !== catalogDigest) failures.push('catalog');
      const result = compareTurn(target(t), reply);
      failures.push(...result.failures, ...result.review.map(tag => 'missing ' + tag));
      if (reply) {
        if (reply.id !== t.id || reply.turn !== t.turn) failures.push('wrong turn');
        if (reply.blocks.length !== Number(t.format !== 'prose')) failures.push('block count');
        for (const a of t.mustBeTrue) {
          const fail = checkAction(reply, a);
          if (fail) failures.push(a.control + ': ' + fail);
          else actions.push(a.control + ' → ' + a.to + ' gives ' + a.metric + ' ' + a.after);
        }
      }
    }
    return {
      key: t.key, path, plannerCalls: row?.plannerCalls ?? 0,
      status: !row ? 'missing' : failures.length ? 'failed' : 'pass',
      source: diagnostics?.source, selection: diagnostics?.capabilities, calls: row?.calls ?? 0,
      expected: t.format, actual: reply && contentOf(reply).format,
      compiler: row?.compiler ?? 'unavailable',
      actions, failures,
    };
  });
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { case: { type: 'string' } } });
  const expected = manifest(values.case);
  for (const path of ['node', 'agent'] as const) {
    const results = score(expected, await replay(expected, scripts, path), path);
    for (const result of results) console.log(JSON.stringify(result));
    if (results.some(t => t.status !== 'pass')) process.exitCode = 1;
  }
}
