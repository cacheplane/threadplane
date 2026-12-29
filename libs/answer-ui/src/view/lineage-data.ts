export interface SheetInput {
  text: string;
  key: number;
  value: number;
}

export const sheetLimit = 65536;
export const tooLarge = 'Use at most 65,536 characters per table.';

const named = (text: string) => text.length > 0 && text === text.trim();

/** Plain TSV. One final newline terminates the last row. A second is a blank row. */
export function readSheet(text: string, name: string) {
  if (text.length > sheetLimit) throw Error(tooLarge);
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  if (lines.length > 129)
    throw Error(`${name} allows up to 128 rows plus headers.`);
  const [head, ...rows] = lines.map((line, i) => {
    const cells = line.split('\t');
    if (cells.some((cell) => cell.length > 128 || /[\p{Cc}\p{Cs}]/u.test(cell)))
      throw Error(
        `${name} row ${i + 1} needs plain text cells of up to 128 characters.`
      );
    return cells;
  });
  if (head.length < 2 || head.length > 12)
    throw Error(
      `${name} needs 2 to 12 columns with headers. Separate cells with tabs.`
    );
  if (!head.every(named) || new Set(head).size !== head.length)
    throw Error(
      `${name} needs unique, nonempty headers without surrounding spaces.`
    );
  rows.forEach((row, i) => {
    if (row.length !== head.length)
      throw Error(`${name} row ${i + 2} needs ${head.length} columns.`);
  });
  return { head, rows };
}

interface Link {
  id: string;
  source: number;
  key: string;
  label: string;
}

function columns({ text, key, value }: SheetInput, name: string) {
  const { head, rows } = readSheet(text, name);
  if (!head[key] || !head[value] || key === value)
    throw Error(`Choose two different columns for ${name}.`);
  return rows.map((row, i) => {
    const source = i + 2;
    if (!named(row[key]))
      throw Error(
        `${name} row ${source} needs a key without surrounding spaces.`
      );
    return { source, key: row[key], value: row[value] };
  });
}

/**
 * The confirmed key identifies a record across edits. Within a revision,
 * each record and each match has its own opaque identity, even two identical
 * matches. Source line numbers only locate evidence in the original paste.
 */
export function joinSheets(
  left: SheetInput,
  right: SheetInput,
  revision: number
) {
  let serial = 0;
  const identify = () => `${revision}.${++serial}`;
  const byKey = new Map<string, Link[]>();
  const inputs = columns(left, 'Records').map(({ key, source, value }) => {
    if (byKey.has(key))
      throw Error(
        `Records row ${source} has a duplicate key. Use one row per key.`
      );
    if (!/^[+-]?\d+$/.test(value) || Math.abs(Number(value)) > 1e9)
      throw Error(
        `Records row ${source} needs an integer from −1,000,000,000 to 1,000,000,000.`
      );
    const matches: Link[] = [];
    byKey.set(key, matches);
    return { id: identify(), source, key, amount: Number(value), matches };
  });
  const excluded: Link[] = [];
  for (const { source, key, value } of columns(right, 'Matches')) {
    if (!named(value))
      throw Error(
        `Matches row ${source} needs a label without surrounding spaces.`
      );
    (byKey.get(key) ?? excluded).push({
      id: identify(),
      source,
      key,
      label: value,
    });
  }

  // Each match contributes at most once. Even 128 × 10⁹ is a safe integer.
  const records = inputs.map((input) => ({
    ...input,
    perMatch: input.amount * input.matches.length,
    once: input.matches.length ? input.amount : 0,
  }));
  const distinct = new Set(
    records.filter((r) => r.matches.length).map((r) => r.amount)
  );
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return {
    records,
    excluded,
    original: sum(records.map((r) => r.amount)),
    perMatch: sum(records.map((r) => r.perMatch)),
    once: sum(records.map((r) => r.once)),
    distinct: sum([...distinct]),
  };
}
