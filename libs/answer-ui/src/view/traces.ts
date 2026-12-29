import type { TraceField } from '../api.js';
import { chartValue } from './codes.js';
import { evidencePart, status } from './evidence.js';
import { makeTable, fillTable } from './table.js';

type Field = Readonly<TraceField>;
function isField(f: Field) {
  const valid = (s: string) =>
    typeof s === 'string' &&
    s.length > 0 &&
    s.length <= 128 &&
    s.trim() === s &&
    !/[\p{Cc}\p{Cs}]/u.test(s);
  if (!Array.isArray(f) || f.length !== 4 || !valid(f[0]) || !valid(f[2]))
    return false;
  const [, attempt, , v] = f;
  return (
    Number.isInteger(attempt) &&
    attempt >= 1 &&
    attempt <= 9999 &&
    (typeof v === 'string'
      ? v.length <= 512
      : v === null || typeof v === 'boolean' || Number.isFinite(v))
  );
}

type Pair = { field: Field; before?: Field; after?: Field };
const literal = (v?: Field) => (v ? JSON.stringify(v[3]) : '—');
function difference(pair: Pair) {
  if (!pair.before) return 'Added';
  if (!pair.after) return 'Missing';
  return pair.before[3] === pair.after[3] ? 'Same' : 'Changed';
}

// The order in the baseline matters. A retry or a reordered payload must
// never shift another operation onto the wrong field.
export const tracesPart = evidencePart((el, p, sources) => {
  const pairs = new Map<string, Pair>();
  for (const which of ['before', 'after'] as const) {
    const value = p[which];
    const grant = typeof value === 'string' ? sources?.get(value) : undefined;
    const fields = Array.isArray(value)
      ? value
      : grant?.kind === 'trace'
      ? grant.fields
      : undefined;
    if (!Array.isArray(fields) || fields.length > 128 || !fields.every(isField))
      return undefined;
    for (const f of fields) {
      const key = JSON.stringify(f.slice(0, 3));
      const pair: Pair = pairs.get(key) ?? { field: f };
      if (pair[which]) {
        el.append(
          status(
            'Duplicate operation, attempt and path. Use a unique correlation key.'
          )
        );
        return {};
      }
      pair[which] = f;
      pairs.set(key, pair);
    }
  }
  if (!pairs.size) {
    el.append(status('Both recordings are empty.'));
    return {};
  }
  const results = Array.from(pairs.values());
  const rows = results.map((pair) => {
    const [name, attempt, path] = pair.field;
    return [
      name + ' #' + attempt,
      path,
      literal(pair.before),
      literal(pair.after),
      difference(pair),
    ];
  });
  const first = rows.findIndex((row) => row[4] === 'Changed');
  const extra = rows.findIndex(
    (row) => row[4] === 'Missing' || row[4] === 'Added'
  );
  let selected = first >= 0 ? first : Math.max(0, extra);
  const note = status(),
    table = makeTable();
  table.dataset.primitive = 'table';
  el.append(note, table);
  let disabled = false;
  function show() {
    const [operation, path, a, b, change] = rows[selected];
    const what =
      first === selected
        ? 'First changed field'
        : extra === selected
        ? 'First unmatched field'
        : change;
    note.textContent =
      what + ' · ' + operation + ' · ' + path + ' · ' + a + ' → ' + b;
    fillTable(
      table,
      {
        tag: 'table',
        depth: 0,
        head: ['Operation', 'Field', 'Before', 'After', 'Result'],
        rows,
        rowKeys: Array.from(pairs.keys()),
        marks: [selected],
        scrub: true,
      },
      {
        i: 0,
        disabled,
        press(code) {
          if (disabled || typeof code !== 'number') return;
          selected = chartValue(code)[1];
          show();
        },
      }
    );
  }
  return {
    disabled(off) {
      disabled = off;
      show();
    },
  };
});
