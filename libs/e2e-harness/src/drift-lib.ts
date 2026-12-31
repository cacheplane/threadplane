// Structural fixture differ. Never a gate by itself: the @drift spec results
// are the gate; this explains a red run. Compares tool names, response kind,
// and a coarse length bucket — deliberately NOT byte equality and NOT meaning.

export interface FixtureEntry {
  match: Record<string, unknown>;
  response: Record<string, unknown>;
  /** Stamped by the aimock recorder: fingerprints of the system prompt and
   * tool definitions that produced the recording. Older fixtures lack it. */
  metadata?: { systemHash?: string; toolsHash?: string };
}

export interface EntrySummary {
  key: string;
  kind: 'text' | 'toolCalls';
  toolNames: string[];
  /** floor(log10(JSON length)) — order-of-magnitude only. */
  lengthBucket: number;
  /** True when the response is empty text with no tool calls — the aimock
   * recorder emits this ("fixture may be incomplete") when it cannot parse
   * tool-call deltas out of a stream. A recorder artifact, not drift. */
  incomplete: boolean;
  systemHash?: string;
  toolsHash?: string;
}

export interface DriftReport {
  changed: Array<{ key: string; reason: string; committed: EntrySummary; recorded: EntrySummary }>;
  /** Pairs whose recorder-stamped systemHash/toolsHash differ: the prompt or
   * tool definitions moved underneath the fixture — not model drift. Only
   * reported when BOTH sides carry the hash. Independent of `changed`. */
  promptChanged: Array<{ key: string; reason: string; committed: EntrySummary; recorded: EntrySummary }>;
  /** Several requests share the same prompt and lack a common step identifier. */
  ambiguous: Array<{ key: string; committed: number; recorded: number }>;
  unmatchedCommitted: string[];
  unmatchedRecorded: string[];
  /** Recorded entries the recorder itself marked as possibly incomplete
   * (empty content, no tool calls). Compared against nothing. */
  incompleteRecordings: string[];
}

function entryKey(e: FixtureEntry): string {
  const m = e.match ?? {};
  return [m['userMessage'] ?? '', m['toolName'] ?? '', m['hasToolResult'] ? 'tr' : '']
    .join('|');
}

// Size only what the model answered. Recordings also carry `reasoning`,
// `recordedTimings` and tool-call ids that hand-written fixtures omit, so
// bucketing the whole response flagged every recording as longer.
function answerOf(response: FixtureEntry['response']): unknown {
  const toolCalls = response?.['toolCalls'];
  return {
    content: response?.['content'],
    toolCalls: Array.isArray(toolCalls)
      ? toolCalls.map((t) => {
          const call = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
          return { name: call['name'], arguments: call['arguments'] };
        })
      : undefined,
  };
}

export function summarizeEntry(e: FixtureEntry): EntrySummary {
  const toolCalls = e.response?.['toolCalls'];
  const names = Array.isArray(toolCalls)
    ? toolCalls
        .map((t) => (t && typeof t === 'object' ? String((t as Record<string, unknown>)['name'] ?? '') : ''))
        .filter(Boolean)
        .sort()
    : [];
  const content = e.response?.['content'];
  const summary: EntrySummary = {
    key: entryKey(e),
    kind: names.length > 0 ? 'toolCalls' : 'text',
    toolNames: names,
    lengthBucket: Math.floor(Math.log10(Math.max(1, JSON.stringify(answerOf(e.response)).length))),
    incomplete: names.length === 0 && (content === '' || content === undefined),
  };
  if (typeof e.metadata?.systemHash === 'string') summary.systemHash = e.metadata.systemHash;
  if (typeof e.metadata?.toolsHash === 'string') summary.toolsHash = e.metadata.toolsHash;
  return summary;
}

// The title and main reply reuse a prompt. Approval and resume can both
// have a tool result. A recording can omit the hand-written match hints.
// Pair repeated requests by explicit selectors only, never by file order or
// the response we are trying to evaluate.
function group(list: FixtureEntry[], keyFor: (entry: FixtureEntry) => string) {
  const groups = new Map<string, FixtureEntry[]>();
  for (const entry of list) {
    const key = keyFor(entry);
    const rows = groups.get(key);
    if (rows) rows.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}

function stepKey({ match }: FixtureEntry): string {
  return JSON.stringify([match.systemMessage, match.toolResultContains, match.turnIndex, match.context]);
}

export function diffFixtures(committed: FixtureEntry[], recorded: FixtureEntry[]): DriftReport {
  const c = group(committed, entryKey);
  const r = group(recorded, entryKey);
  const report: DriftReport = { changed: [], promptChanged: [], ambiguous: [], unmatchedCommitted: [], unmatchedRecorded: [], incompleteRecordings: [] };
  for (const key of new Set([...c.keys(), ...r.keys()])) {
    const left = c.get(key) ?? [];
    const right = r.get(key) ?? [];
    if (left.length === 1 && right.length === 1) {
      compare(key, left[0], right[0]);
      continue;
    }
    const before = group(left, stepKey);
    const after = group(right, stepKey);
    let paired = 0;
    for (const [step, entries] of before) {
      const matches = after.get(step);
      if (entries.length !== 1 || matches?.length !== 1) continue;
      compare(key, entries[0], matches[0]);
      paired++;
    }
    if (paired < left.length && paired < right.length) {
      report.ambiguous.push({ key, committed: left.length - paired, recorded: right.length - paired });
    } else {
      for (let i = paired; i < left.length; i++) report.unmatchedCommitted.push(key);
      for (let i = paired; i < right.length; i++) report.unmatchedRecorded.push(key);
    }
  }
  return report;

  function compare(key: string, previous: FixtureEntry, current: FixtureEntry) {
    const cs = summarizeEntry(previous);
    const rs = summarizeEntry(current);
    if (rs.incomplete) { report.incompleteRecordings.push(key); return; }
    const reasons: string[] = [];
    if (cs.kind !== rs.kind) reasons.push(`kind: ${cs.kind} -> ${rs.kind}`);
    if (cs.toolNames.join(',') !== rs.toolNames.join(',')) reasons.push(`toolNames: [${cs.toolNames}] -> [${rs.toolNames}]`);
    if (cs.lengthBucket !== rs.lengthBucket) reasons.push(`lengthBucket: ${cs.lengthBucket} -> ${rs.lengthBucket}`);
    if (reasons.length) report.changed.push({ key, reason: reasons.join('; '), committed: cs, recorded: rs });
    // Hash mismatch means our prompt/tools moved, not the model. Absent hashes
    // (pre-metadata fixtures) prove nothing, so only compare when both exist.
    const promptReasons: string[] = [];
    if (cs.systemHash && rs.systemHash && cs.systemHash !== rs.systemHash)
      promptReasons.push(`systemHash: ${cs.systemHash} -> ${rs.systemHash}`);
    if (cs.toolsHash && rs.toolsHash && cs.toolsHash !== rs.toolsHash)
      promptReasons.push(`toolsHash: ${cs.toolsHash} -> ${rs.toolsHash}`);
    if (promptReasons.length) report.promptChanged.push({ key, reason: promptReasons.join('; '), committed: cs, recorded: rs });
  }
}
