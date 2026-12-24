import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { askScenario as s } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

const backups = read('examples/chat/python/src/backups.py');
const recording = read('examples/chat/angular/public/hero-replay.json');
const suggestions = read('examples/chat/angular/src/app/modes/welcome-suggestions.ts');
const panel = read('libs/angular/chat/src/lib/compositions/chat-interrupt-panel/chat-interrupt-panel.component.ts');
const shell = read('examples/chat/angular/src/app/shell/demo-shell.component.ts');
const post = read('apps/website/content/blog/2026-12-15-when-should-an-agent-ask-a-human.mdx')
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

/** Python's json.dumps with its default separators, for the shapes the tools return. */
function pyDumps(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(pyDumps).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .map(([key, item]) => `${JSON.stringify(key)}: ${pyDumps(item)}`)
      .join(', ')}}`;
  }
  return JSON.stringify(value);
}

/** The seed rows as backups.py lists them. */
function seed() {
  return [...backups.matchAll(/\{"id": "([^"]+)", "location": "[^"]+", "created_at": "([^"]+)", "size_gb": ([\d.]+)(, "retain": True)?\}/g)].map(
    ([, id, created, size, retain]) => ({ id, created, sizeGb: Number(size), ...(retain ? { retain: true as const } : {}) }),
  );
}

const DAY = 24 * 60 * 60 * 1000;
const age = (created: string) => (Date.parse(s.today) - Date.parse(created)) / DAY;
const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

/** The fences between an opening and closing tag in the post, in order. */
function fencesIn(text: string): string[][] {
  return [...text.matchAll(/^```\w*\n([\s\S]*?)^```$/gm)].map(([, body]) => body.replace(/\n$/, '').split('\n'));
}

/** True when every line but the `...` elisions appears in the source, in order. */
function copiedFrom(lines: readonly string[], source: string) {
  const sourceLines = source.split('\n').map((line) => line.trim());
  let at = 0;
  for (const line of lines) {
    const wanted = line.trim();
    if (wanted === '' || wanted === '...' || wanted === '// ...') continue;
    const found = sourceLines.indexOf(wanted, at);
    if (found < 0) return wanted;
    at = found + 1;
  }
  return true;
}

describe('ask-a-human figures scenario', () => {
  it("matches the demo's inventory and frozen clock", () => {
    expect(backups).toContain(`INVENTORY_TODAY = "${s.today}"`);
    expect(s.inventory).toEqual(seed());
    const old = s.inventory.filter((row) => age(row.created) >= s.olderThanDays);
    expect(old).toHaveLength(5);
    expect(ids(s.inventory.filter((row) => row.retain))).toEqual([...s.retained]);
    expect(ids(old.filter((row) => !row.retain))).toEqual([...s.deletable]);
    const freed = old.filter((row) => !row.retain).reduce((sum, row) => sum + row.sizeGb, 0);
    expect(Math.round(freed * 10) / 10).toBe(s.freedGb);
  });

  it("states the reason approval_reason() builds, as the recording shows it", () => {
    expect(backups).toContain('f"Delete {len(targets)} backups ({total_gb} GB): {ids}. "');
    expect(backups).toContain('"This permanently removes them from storage and cannot be undone."');
    expect(s.reason).toBe(
      `Delete ${s.deletable.length} backups (${s.freedGb} GB): ${s.deletable.join(', ')}. This permanently removes them from storage and cannot be undone.`,
    );
    expect(recording).toContain(JSON.stringify(s.reason).slice(1, -1));
    expect(s.questionCases.find((item) => item.id === 'delete')?.returns).toBe(s.reason);
  });

  it("uses the demo's prompt and the recorded reply", () => {
    expect(suggestions).toContain(`value: '${s.prompt}'`);
    expect(recording).toContain(s.prompt);
    // The figure renders plain text. The recorded assistant emphasized the size.
    expect(recording).toContain(s.answers.accept.reply.replace(`${s.freedGb} GB`, `**${s.freedGb} GB**`));
    expect(s.listed).toBe(`list_backups · 5 of ${s.inventory.length} backups are older than ${s.olderThanDays} days`);
  });

  it('returns what the tools return, key for key', () => {
    expect(backups).toContain('"deleted": ids,');
    expect(backups).toContain('return round(sum(b["size_gb"] for b in targets), 1)');
    expect(backups).toContain('"total_gb": _total_gb(targets),');
    expect(backups).toContain('"freed_gb": _total_gb(targets),');
    expect(s.answers.accept.result).toBe(
      pyDumps({ deleted: [...s.deletable], freed_gb: s.freedGb, remaining: s.inventory.length - s.deletable.length }),
    );
    expect(recording).toContain(JSON.stringify(s.answers.accept.result).slice(1, -1));

    expect(backups).toContain(
      '{"deleted": [], "declined": True, "human_response": str(decision or ""), "remaining": len(inventory)}',
    );
    const declined = (words: string) =>
      pyDumps({ deleted: [], declined: true, human_response: words, remaining: s.inventory.length });
    expect(s.answers.ignore.result).toBe(declined(s.answers.ignore.value));
    const ambiguous = s.questionCases.find((item) => item.id === 'ambiguous')!;
    expect(ambiguous.returns).toBe(declined('approve the prod ones but keep staging'));
    expect(backups).toContain('("approve the prod ones but keep staging") is NOT a yes');

    expect(backups).toContain('{"deleted": [], "refused": ids, "error": error}');
    expect(backups).toContain(`f"Unknown backup ids: {', '.join(unknown)}. Nothing was deleted."`);
    expect(backups).toContain(`f"Refused: {', '.join(retained)} tagged retain and cannot be deleted. Nothing was deleted."`);
    const retained = s.questionCases.find((item) => item.id === 'retained')!;
    expect(retained.returns).toBe(
      pyDumps({
        deleted: [],
        refused: ['bk-2026-03-15-prod'],
        error: 'Refused: bk-2026-03-15-prod tagged retain and cannot be deleted. Nothing was deleted.',
      }),
    );
    expect(retained.call).toContain(s.retained[0]);
    const guessed = s.questionCases.find((item) => item.id === 'guessed')!;
    expect(ids(s.inventory)).not.toContain('bk-2026-06-01-prod');
    expect(guessed.returns).toBe(
      pyDumps({
        deleted: [],
        refused: ['bk-2026-06-01-prod'],
        error: 'Unknown backup ids: bk-2026-06-01-prod. Nothing was deleted.',
      }),
    );
  });

  it("answers with the panel's real labels and the values the demo sends", () => {
    expect(panel).toContain(s.panelTitle);
    expect(panel).toContain(`(click)="choose('accept')">${s.answers.accept.label}</button>`);
    expect(panel).toContain(`(click)="choose('ignore')">${s.answers.ignore.label}</button>`);
    expect(shell).toMatch(new RegExp(`case 'accept':\\s+resume = '${s.answers.accept.value}';`));
    expect(shell).toMatch(new RegExp(`case 'ignore':\\s+resume = '${s.answers.ignore.value}';`));
    // is_approval() accepts the first and nothing else here.
    const words = backups.match(/_APPROVAL_WORDS = \(([\s\S]*?)\)/)![1];
    expect(words).toContain(`"${s.answers.accept.value}"`);
    expect(words).not.toContain(`"${s.answers.ignore.value}"`);
    expect(s.answers.accept.sent).toBe(`Resumed with "${s.answers.accept.value}"`);
    expect(s.answers.ignore.sent).toBe(`Resumed with "${s.answers.ignore.value}"`);
  });

  it('marks exactly one question per gated case', () => {
    expect(s.questionCases.filter((item) => item.outcome === 'Asks first').map((item) => item.fires)).toEqual(['undo']);
    expect(s.questionCases.filter((item) => item.fires === null).map((item) => item.outcome)).toEqual(['Runs']);
  });

  it('copies each framework sample from its example and lights the pause', () => {
    const block = post.match(/<PauseCodeFigure>([\s\S]*?)<\/PauseCodeFigure>/)![1];
    const fences = fencesIn(block);
    expect(fences).toHaveLength(s.pauseCases.length);
    const PAUSE: Record<string, RegExp> = {
      langgraph: /interrupt\(/,
      'agent-framework': /approval_mode="always_require"/,
      strands: /tool_context\.interrupt\(|"book_meeting"|reason=|^\s*\)$/,
      mastra: /suspend\?\.\(\{|site:|nights:|total_usd|^\s*\}\);$/,
      'pydantic-ai': /tool_call_approved|ApprovalRequired/,
      b4run: /approve: \[\{ tool: "fileFlightPlan", allowAlways: false \}\]/,
    };
    s.pauseCases.forEach((item, index) => {
      const fence = fences[index];
      for (const line of item.lines) {
        expect(line, item.id).toBeLessThanOrEqual(fence.length);
        expect(fence[line - 1], item.id).toMatch(PAUSE[item.id]);
      }
      if (item.source) expect(copiedFrom(fence, read(item.source)), item.id).toBe(true);
    });
    // The two without a file here are labelled as such.
    expect(s.pauseCases.filter((item) => !item.source).map((item) => item.id)).toEqual(['pydantic-ai', 'b4run']);
  });

  it("copies the post's delete_backups from the demo", () => {
    const [tool] = fencesIn(post.split('<PauseCodeFigure>')[0]);
    expect(tool[1]).toBe('def delete_backups(');
    expect(copiedFrom(tool, backups)).toBe(true);
  });

  it("copies the Threadplane approvals from the Strands example's React and Angular apps", () => {
    const section = post.split('## How does Threadplane connect to each one?')[1].split('\n## ')[0];
    const [react, angular, ...rest] = fencesIn(section);
    expect(rest).toEqual([]);
    expect(copiedFrom(react, read('cockpit/runtimes/aws-strands/react/src/approval.tsx'))).toBe(true);
    expect(react[0]).toBe('export function Approval() {');
    const component = read('cockpit/runtimes/aws-strands/angular/src/app/aws-strands.component.ts');
    expect(copiedFrom(angular, component)).toBe(true);
    expect(angular).toContain('  { pause: p.pause }');
    // The option the Angular sample passes is the session's stale-pause guard.
    const session = read('libs/ag-ui/src/runtime/create-session.ts');
    expect(session).toContain('readonly pause?: string;');
    expect(session).toContain("'Stale pause: read the pending decision again before answering.'");
  });

  it('matches the post', () => {
    expect(post).toContain('The inventory has eight backups.');
    expect(post).toContain('Five are older than 90 days, and two of those carry a `retain: true` hold.');
    expect(post).toContain(`three backups deleted, ${s.freedGb} GB freed, five left.`);
    expect(post).toContain(`"${s.answers.accept.value}"`);
    expect(post).toContain(`"${s.answers.ignore.value}"`);
    expect(post).toContain('"Approve the prod ones but keep staging"');
    for (const figure of ['ThreeQuestionsFigure', 'CleanupReplayFigure', 'PauseCodeFigure']) expect(post).toContain(`<${figure}`);
  });

  it('the figures render scenario literals rather than building words around values', () => {
    for (const file of ['ThreeQuestionsFigure.tsx', 'CleanupReplayFigure.tsx', 'PauseCodeFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter((body) => body.includes('${') && /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, '')));
      expect(phrases, file).toEqual([]);
    }
  });
});
