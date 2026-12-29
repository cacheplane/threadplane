import type { ViewItem } from '../api.js';
import { choice } from './choice.js';
import { chartValue, viewValue } from './codes.js';
import { joinSheets, type SheetInput } from './lineage-data.js';
import { sheetEditor } from './lineage-editor.js';
import { disable, type Part } from './part.js';
import { fillTable, makeTable } from './table.js';

type Join = ReturnType<typeof joinSheets>;
type RecordRow = Join['records'][number];
type Pair = [SheetInput, SheetInput];

function original({ records, matches }: ViewItem): Pair {
  if (!records && !matches) {
    records = [
      ['A', 12],
      ['B', 8],
    ];
    matches = [
      ['A', 'red'],
      ['A', 'blue'],
      ['B', 'red'],
    ];
  }
  const sheet = (
    value: string,
    rows: [string, string | number][]
  ): SheetInput => ({
    text: [['Key', value], ...rows].map((row) => row.join('\t')).join('\n'),
    key: 0,
    value: 1,
  });
  return [sheet('Amount', records ?? []), sheet('Label', matches ?? [])];
}

function explain({ key, amount, matches }: RecordRow, once: boolean) {
  const n = matches.length;
  if (!n) return `${key} has no match, so its ${amount} drops out.`;
  if (n === 1) return `${key} contributes ${amount} once.`;
  if (once) return `${key} contributes ${amount} once across ${n} matches.`;
  return `${key} contributes ${amount} ${
    n === 2 ? 'twice' : n + ' times'
  } because it has ${n} matches.`;
}

function finding({ records, distinct }: Join, once: boolean) {
  if (!records.length) return 'No records to join.';
  const repeated = records.filter((r) => r.matches.length > 1);
  const missing = records.filter((r) => !r.matches.length);
  const matched = records.filter((r) => r.matches.length);
  const summary =
    records.length <= 3
      ? records.map((r) => explain(r, once)).join(' ')
      : [
          repeated.length === 1
            ? explain(repeated[0], once)
            : `${repeated.length} keys have multiple matches.`,
          missing.length === 1
            ? explain(missing[0], once)
            : `${missing.length} keys have no match.`,
        ].join(' ');
  return new Set(matched.map((r) => r.amount)).size < matched.length
    ? summary +
        ` Different keys share an amount. Summing distinct matched amounts gives ${distinct}.`
    : summary;
}

function contribution(row: RecordRow, once: boolean) {
  if (once) return String(row.once);
  const n = row.matches.length;
  if (n < 2) return String(row.perMatch);
  const part = row.amount < 0 ? '(' + row.amount + ')' : String(row.amount);
  return (
    (n === 2 ? part + ' + ' + part : part + ' × ' + n) + ' = ' + row.perMatch
  );
}

function section(name: string, ...children: (Node | string)[]) {
  const el = document.createElement('div');
  el.className = 'lineage-' + name;
  el.append(...children);
  return el;
}

function table(name: string) {
  const el = makeTable();
  el.className = 'lineage-' + name;
  el.dataset.primitive = 'table';
  return el;
}

/** The pair under review stays here. Neither the frame nor its press channel has access to it. */
function mount(el: HTMLElement, item: ViewItem) {
  const seed = original(item);
  const source =
    item.records || item.matches ? '' : 'Sample tables';
  let active: Pair | undefined = seed;
  let revision = 1;
  let joined: Join | undefined = joinSheets(...seed, revision);
  let selected: string | undefined;
  let once = false;
  let off = false;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', item.label || 'Inner join');

  function button(text: string, act: () => void, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    if (!primary) button.className = 'lineage-secondary';
    button.textContent = text;
    button.onclick = () => {
      if (!off) act();
    };
    return button;
  }
  const title = document.createElement('b');
  const edit = button('Edit or paste tables', () => {
    left.load(active?.[0]);
    right.load(active?.[1]);
    editing(true);
  });
  const totals = section('totals');
  const summary = section('summary');
  const status = section('status', totals, summary);
  status.setAttribute('role', 'status');
  const mode = choice.make();
  mode.dataset.primitive = 'choice';
  const records = table('records');
  const detail = section('detail');
  detail.setAttribute('aria-live', 'polite');
  const evidence = table('evidence');
  const excluded = table('excluded');
  const result = section(
    'result',
    section('head', title, edit),
    status,
    mode,
    section('trace', records, detail),
    excluded
  );

  const alert = section('error');
  alert.setAttribute('role', 'alert');
  alert.dataset.tone = 'bad';
  const report = (message: string) => {
    alert.textContent = message;
  };
  const left = sheetEditor('Records', 'Amount', report);
  const right = sheetEditor('Matches', 'Label', report);
  const apply = button(
    'Apply tables',
    () => {
      const next: Pair = [left.read(), right.read()];
      try {
        joined = joinSheets(...next, ++revision);
      } catch (error) {
        report((error as Error).message);
        return;
      }
      active = next;
      if (!joined.records.some((r) => r.key === selected)) selected = undefined;
      editing(false);
    },
    true
  );
  const cancel = button('Cancel', () => editing(false));
  const clear = button('Clear both', () => {
    active = joined = selected = undefined;
    once = false;
    left.load();
    right.load();
    show();
    editing(true);
  });
  const restore = button('Restore original', () => {
    active = seed;
    joined = joinSheets(...seed, ++revision);
    selected = undefined;
    once = false;
    editing(false);
  });
  const editor = section(
    'editor',
    section(
      'help',
      'Edits stay in this block. Paste tab-separated cells with headers, up to 128 rows per table. Choose the columns below. Keys must match exactly. Use one integer amount per key.'
    ),
    section('inputs', left.el, right.el),
    alert,
    section('actions', apply, cancel, clear, restore)
  );
  editor.hidden = true;
  el.replaceChildren(result, editor);

  function editing(open: boolean) {
    report('');
    result.hidden = open;
    editor.hidden = !open;
    cancel.hidden = !active;
    if (open) left.area.focus();
    else {
      left.load();
      right.load();
      show();
      edit.focus();
    }
  }

  function show() {
    const rows = joined?.records ?? [];
    const extra = joined?.excluded ?? [];
    title.textContent = [item.label, active === seed ? source : 'Local tables']
      .filter(Boolean)
      .join(' · ');
    mode.hidden = !rows.some((r) => r.matches.length > 1);
    if (mode.hidden) once = false;
    else
      choice.draw(
        mode,
        {
          tag: 'choice',
          depth: 0,
          label: 'Count',
          options: ['Per match', 'Once per matched key'],
          value: Number(once),
        },
        {
          i: 0,
          disabled: off,
          press(code) {
            if (off || typeof code !== 'number') return;
            once = viewValue(code) === 1;
            show();
          },
        }
      );
    totals.replaceChildren();
    if (joined) {
      const total = (label: string, value: number) => {
        const name = document.createElement('span');
        const bold = document.createElement('b');
        bold.textContent = String(value);
        name.append(label + ' ', bold);
        totals.append(name);
      };
      total('Original', joined.original);
      total(
        once ? 'Once per matched key' : 'Per match',
        once ? joined.once : joined.perMatch
      );
    }
    summary.textContent = joined ? finding(joined, once) : '';

    const at = rows.findIndex((r) => r.key === selected);
    records.hidden = !rows.length;
    fillTable(
      records,
      {
        tag: 'table',
        depth: 0,
        head: ['Key', 'Amount', 'Matches', 'Added'],
        label: 'Select a record to trace its matches',
        scrub: true,
        strong: [3],
        marks: at < 0 ? [] : [at],
        rowKeys: rows.map((r) => r.id),
        rows: rows.map((r) => [
          r.key,
          String(r.amount),
          r.matches.length > 3
            ? r.matches.length + ' matches'
            : r.matches.map((m) => m.label).join(', ') || 'No match',
          contribution(r, once),
        ]),
      },
      {
        i: 0,
        disabled: off,
        press(code) {
          if (off || typeof code !== 'number') return;
          const key = rows[chartValue(code)[1]]?.key;
          selected = key === selected ? undefined : key;
          show();
        },
      }
    );
    const row = rows[at];
    const links = row?.matches ?? [];
    const passive = { i: 0, disabled: true, press: () => undefined };
    fillTable(
      evidence,
      {
        tag: 'table',
        depth: 0,
        head: once ? ['Match row', 'Label'] : ['Match row', 'Label', 'Added'],
        label: 'Matching rows',
        rowKeys: links.map((m) => m.id),
        rows: links.map((m) => [
          String(m.source),
          m.label,
          ...(once ? [] : [String(row.amount)]),
        ]),
      },
      passive
    );
    detail.hidden = !row;
    detail.replaceChildren();
    if (row) {
      detail.append(`Record row ${row.source} · ${explain(row, once)}`);
      if (links.length) detail.append(evidence);
    }
    excluded.hidden = !extra.length;
    fillTable(
      excluded,
      {
        tag: 'table',
        depth: 0,
        head: ['Match row', 'Key', 'Label'],
        label: 'Excluded because no record has this key',
        rowKeys: extra.map((m) => m.id),
        rows: extra.map((m) => [String(m.source), m.key, m.label]),
      },
      passive
    );
  }

  return (disabled: boolean) => {
    off = disabled;
    for (const b of [edit, apply, cancel, clear, restore]) disable(b, off);
    editor
      .querySelectorAll<HTMLSelectElement | HTMLTextAreaElement>(
        'select, textarea'
      )
      .forEach((field) => {
        field.disabled = off;
      });
    show();
  };
}

const mounted = new WeakMap<
  HTMLElement,
  { source: string; update: ReturnType<typeof mount> }
>();

export const lineagePart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    const source = JSON.stringify([item.label, item.records, item.matches]);
    let state = mounted.get(el);
    if (state?.source !== source)
      mounted.set(el, (state = { source, update: mount(el, item) }));
    state.update(disabled || !!item.disabled);
  },
  focus: (el) =>
    el.querySelector('textarea:not([hidden])')?.closest('[hidden]')
      ? el.querySelector('button')
      : el.querySelector('textarea'),
  leave(el) {
    mounted.delete(el);
    el.replaceChildren();
  },
};
