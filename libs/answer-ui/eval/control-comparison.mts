import {
  createMarkdown,
  type MarkdownNode,
} from '@threadplane/content/markdown';

type Cell = number | string;
type Comparison = {
  headers: readonly string[];
  before: readonly Cell[];
  after: readonly Cell[];
};
type Reading = { label: string; value: Cell };
type Destinations = {
  controls: readonly Reading[];
  result: Reading;
};
type Guidance =
  | ({ kind: 'comparison' } & Comparison)
  | ({ kind: 'destinations' } & Destinations)
  | { kind: 'instructions' };

function singleBlock(text: string) {
  const parser = createMarkdown({
    generation: 'guidance',
    phase: 'complete',
    content: text,
  });
  try {
    const root = parser.getSnapshot().root;
    if (
      root?.status === 'complete' &&
      root.children.length === 1 &&
      !root.citations.size &&
      !root.linkDefinitions.size &&
      root.children[0].status === 'complete'
    )
      return root.children[0];
    return undefined;
  } finally {
    parser.dispose();
  }
}

/** Offline alternative to prose guidance when a fixture permits a table.
 * Supply the complete expected display, including the row labels. An exact
 * match covers the controls and the results in the requested order. */
export function matchesControlComparison(text: string, expected: Comparison) {
  const columns = expected.headers.length;
  const rows = [expected.headers, expected.before, expected.after];
  if (
    columns < 3 ||
    rows.some((row) => row.length !== columns) ||
    text.length > 2048
  )
    return false;

  // A Markdown parser may pad short rows or truncate surplus cells.
  const lines = text.trim().split(/\r?\n/);
  if (
    lines.length !== 4 ||
    lines.some(
      (line) =>
        !line.startsWith('|') ||
        !line.endsWith('|') ||
        line.split('|').length !== columns + 2
    )
  )
    return false;
  if (
    !lines[1]
      .slice(1, -1)
      .split('|')
      .every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
  )
    return false;

  const table = singleBlock(text);
  if (
    table?.type !== 'table' ||
    table.children.length !== rows.length ||
    table.alignments.length !== columns
  )
    return false;
  return table.children.every(
    (row, i) =>
      row.isHeader === (i === 0) &&
      row.status === 'complete' &&
      row.children.length === columns &&
      row.children.every((cell, j) => {
        if (cell.status !== 'complete') return false;
        let value = '';
        for (const node of cell.children) {
          if (node.type !== 'text' || node.status !== 'complete') return false;
          value += node.text;
        }
        return value.trim() === String(rows[i][j]);
      })
  );
}

/** A row is plain text, optionally with a bold value. Do not flatten links,
 * deleted text, task checkboxes, soft line breaks or nested instructions. */
function readingMatches(
  nodes: readonly MarkdownNode[],
  { label, value }: Reading
) {
  const [key, emphasis] = nodes;
  if (key?.type !== 'text' || key.status !== 'complete') return false;
  if (nodes.length === 1) return key.text === label + ': ' + value;
  if (
    nodes.length !== 2 ||
    key.text !== label + ': ' ||
    emphasis.type !== 'strong' ||
    emphasis.status !== 'complete' ||
    emphasis.children.length !== 1
  )
    return false;
  const child = emphasis.children[0];
  return (
    child.type === 'text' &&
    child.status === 'complete' &&
    child.text === String(value)
  );
}

function matchesDestinations(text: string, { controls, result }: Destinations) {
  const rows = [...controls, result];
  if (
    !controls.length ||
    rows.some(({ label, value }) => !label.trim() || !String(value).trim()) ||
    new Set(rows.map((r) => r.label)).size !== rows.length ||
    text.trim().split(/\r?\n/).length !== rows.length
  )
    return false;
  const block = singleBlock(text);
  if (block?.type === 'list') {
    return (
      !block.ordered &&
      block.children.length === rows.length &&
      block.children.every((item, i) => {
        const paragraph = item.children[0];
        return (
          item.status === 'complete' &&
          !item.task &&
          item.children.length === 1 &&
          paragraph.type === 'paragraph' &&
          paragraph.status === 'complete' &&
          readingMatches(paragraph.children, rows[i])
        );
      })
    );
  }
  if (block?.type !== 'paragraph') return false;
  const lines: MarkdownNode[][] = [[]];
  for (const node of block.children) {
    if (node.type === 'hard-break' && node.status === 'complete')
      lines.push([]);
    else lines[lines.length - 1].push(node);
  }
  return (
    lines.length === rows.length &&
    lines.every((line, i) => readingMatches(line, rows[i]))
  );
}

function hasSettings(text: string, expected: Guidance) {
  const lines = text.trim().split(/\r?\n/);
  // Even if every label is wrong, a sequence of scalar readings isn't prose.
  if (
    lines.length > 1 &&
    lines.every((line) => /^[^:]+:\s*(?:\*\*[^*]+\*\*|\S+)\s*$/.test(line))
  )
    return true;
  // Also catch incomplete lists and settings mixed with other instructions.
  const fields =
    expected.kind === 'comparison'
      ? expected.headers
          .slice(1, -1)
          .map((label, i) => ({ label, value: expected.after[i + 1] }))
      : expected.kind === 'destinations'
      ? expected.controls
      : [];
  return lines.some((line) => {
    const plain = line
      .trim()
      .replace(/^[-*+] (?:\[[ xX]\] )?/, '')
      .replaceAll('**', '');
    return fields.some(({ label, value }) => {
      if (!plain.startsWith(label + ':')) return false;
      const setting = plain.slice(label.length + 1).trim();
      return setting === String(value) || !/\s/.test(setting);
    });
  });
}

/** Keep the original fixture-specific checks for prose. A table or a list
 * of settings is judged as a whole, never rescued by a keyword elsewhere.
 * The fixture must explicitly permit the corresponding form of guidance. */
export function scoreControlGuidance(
  text: string,
  expected: Guidance,
  checkProse: (text: string) => boolean
) {
  if (text.includes('|'))
    return (
      expected.kind === 'comparison' && matchesControlComparison(text, expected)
    );
  if (hasSettings(text, expected))
    return (
      expected.kind === 'destinations' &&
      text.length <= 2048 &&
      matchesDestinations(text, expected)
    );
  return checkProse(text);
}
