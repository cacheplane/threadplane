import { parse } from '@babel/parser';
import type { JSXElement, JSXFragment, Statement } from '@babel/types';
import { clock } from './clock';
import { hookPolicy } from './hook-policy';
import { maxProgramSize, type Program } from './protocol';

function parseBody(source: string) {
  const ast = parse(source, {
    sourceType: 'script',
    strictMode: true,
    plugins: ['jsx'],
  }).program;
  if (ast.directives.length || ast.interpreter)
    throw Error('Expected JSX functions');
  return ast.body;
}
/**
 * The children of the outer stack, each of them a node of the frame, and where
 * the first can begin. An element of another kind is one node by itself.
 */
function parts(tree: JSXElement | JSXFragment) {
  const outer =
    tree.type === 'JSXFragment' ? tree.openingFragment : tree.openingElement;
  if (
    outer.type === 'JSXOpeningElement' &&
    (outer.name.type !== 'JSXIdentifier' ||
      outer.name.name !== 'stack' ||
      outer.attributes.length)
  )
    return { opening: tree.start, children: [tree] };
  const children = tree.children.filter(
    (n) =>
      !(n.type === 'JSXText' && !n.value.trim()) &&
      // A comment between two children.
      !(
        n.type === 'JSXExpressionContainer' &&
        n.expression.type === 'JSXEmptyExpression'
      )
  );
  if (
    children.some(
      (n) => n.type === 'JSXText' || n.type === 'JSXSpreadChild'
    )
  )
    throw Error('Use elements directly under the outer stack');
  return { opening: outer.end, children };
}
function answer(body: Statement[]) {
  const root = body.at(-1);
  if (
    root?.type !== 'FunctionDeclaration' ||
    root.id?.name !== 'Answer' ||
    root.params.length ||
    root.async ||
    root.generator ||
    root.body.directives.length
  )
    throw Error('Expected function Answer()');
  const last = root.body.body.at(-1);
  const tree = last?.type === 'ReturnStatement' ? last.argument : undefined;
  if (tree?.type !== 'JSXElement' && tree?.type !== 'JSXFragment')
    throw Error('Answer must return an element, such as <stack>…</stack>');
  const { opening, children } = parts(tree);
  const state = root.body.body.slice(0, -1);
  if (
    state.some(
      (n) =>
        ![
          'VariableDeclaration',
          'FunctionDeclaration',
          'ExpressionStatement',
        ].includes(n.type)
    )
  )
    throw Error('Expected hook declarations');
  return {
    helpers: body.slice(0, -1),
    state,
    children,
    opening,
  };
}

// Two slips with a single possible reading. The result still has to pass the
// same policy as everything else.
const slip = /\.(?:map|filter|find|findIndex|some|every|flatMap) (?=\w+ => )/g;
/** Put back the parentheses of `list.map x => …`, one or both of them. */
function mend(line: string) {
  const calls = [...line.matchAll(slip)];
  // A slip, not a habit. Each one reads the line again.
  if (calls.length > 8) return line;
  for (const { index, 0: call } of calls.reverse()) {
    // Words that only look like it.
    if (line.slice(0, index).split('"').length % 2 === 0) continue;
    const start = index + call.length;
    let depth = 0;
    let end = start;
    // The function goes on to the first closing sign that is not its own.
    for (; end < line.length; end++) {
      if (line[end] === '"') {
        const quote = line.indexOf('"', end + 1);
        if (quote < 0) return line;
        end = quote;
      } else if ('([{'.includes(line[end])) depth++;
      else if (')]}'.includes(line[end]) && --depth < 0) break;
    }
    if (depth >= 0) continue;
    line =
      line.slice(0, start - 1) +
      '(' +
      line.slice(start, end) +
      (line[end] === ')' ? '' : ')') +
      line.slice(end);
  }
  return line;
}
function parseAnswer(source: string) {
  try {
    return parseBody(source);
  } catch (error) {
    // The parenthesis that `return (` opened.
    const mended = [source.replace(/((?:<\/\w*>|\/>)\s*)\}\s*$/, '$1)}')];
    // A file that stops after its outer element lacks that parenthesis and
    // the brace of the function, or the brace alone. They go at the end, so
    // every line keeps its number.
    if (/(?:<\/\w*>|\/>)[\s);]*$/.test(source))
      mended.push(source + ')}', source + '}');
    for (const closed of mended) {
      if (closed === source) continue;
      let body: Statement[];
      try {
        body = parseBody(closed);
      } catch {
        continue;
      }
      // Closing a helper that stopped early would only hide where it stopped.
      const root = body.at(-1);
      if (root?.type === 'FunctionDeclaration' && root.id?.name === 'Answer')
        return body;
    }
    throw error;
  }
}

// Every attempt reads the source again from its start. One of ordinary size
// never reads this much in all. One near the size limit would hold the page
// for seconds, so past this only the last parse, which decides the result
// anyway, is left.
const maxSpeculated = 1_000_000;
// A short source can be slow to refuse, so the attempts have a time limit as
// well. A phone a sixth as fast as a laptop reads an ordinary block in less.
const maxSpeculatedMs = 200;

// Try closing only the outer stack and function. A speculative parse can
// publish real, complete children only. The actual closing syntax is mandatory.
export function jsxStream(
  publish: (program: Program, end: number, line?: number) => void,
  language: 'original' | 'expanded' = 'expanded'
) {
  const policy = hookPolicy(true, true, language === 'expanded');
  let source = '',
    emitted = 0,
    revision = 0,
    header = '',
    attempts = 0,
    braces = 0,
    speculated = 0,
    spent = 0,
    open = 0,
    inAnswer = false,
    inStack = false;
  const ends: number[] = [];
  function compile(body: Statement[], end: number, final: boolean) {
    const { helpers, state, children, opening } = answer(body);
    if (children.length > 32)
      throw Error('The outer stack takes at most 32 elements, and this has more');
    if (
      !opening ||
      opening > source.length ||
      children.length < revision
    )
      throw Error('Invalid JSX structure');
    if (revision && source.slice(0, opening) !== header)
      throw Error('Changed JSX header');
    for (let i = 0; i < revision; i++)
      if (children[i].end !== ends[i]) throw Error('Changed JSX child');
    if (final && !children.length) throw Error('Empty JSX answer');
    for (const n of children.slice(revision)) {
      if (!n.end || n.end > source.length) {
        // An outer element that is one child, closed here only to be tried.
        if (!final) return;
        throw Error('Incomplete JSX child');
      }
      let setup = '';
      if (!revision) {
        header = source.slice(0, opening);
        setup = policy.components(helpers) + policy.logic(state, false);
      }
      // A condition or a list may draw nothing or several things. Each child
      // is one node of the frame, so it gets a stack of its own.
      const code =
        's=>{' +
        setup +
        '\nreturn ()=>s.view(' +
        (n.type === 'JSXElement'
          ? policy.tree(n)
          : '{tag:"stack",props:{},children:[' +
            policy.tree(n.type === 'JSXExpressionContainer' ? n.expression : n) +
            ']}') +
        ')}';
      emitted += code.length;
      if (emitted > maxProgramSize) throw Error('Program too large');
      ends.push(n.end);
      revision++;
      publish(
        {
          ...(revision === 1
            ? { kind: 'init', hooks: true, atoms: true, selective: true }
            : { kind: 'append' }),
          source: code,
          revision,
        },
        end,
        n.loc?.end.line
      );
    }
  }
  /** `whole` when the rest of the source comes at once. Then only the end is read. */
  return (raw: string, end: number, whole = false) => {
    if (raw.trim() === ':::') {
      compile(parseAnswer(source), end, true);
      return revision;
    }
    const line = mend(raw);
    // How many braces are open, but for those in quotes.
    for (const brace of line.replace(/"[^"]*"/g, '').match(/[{}]/g) ?? [])
      open += brace === '{' ? 1 : -1;
    source += line + '\n';
    if (whole) return 0;
    inAnswer ||= line.includes('function Answer');
    inStack ||= line.includes('<stack>');
    // A child ends in a tag, or in the brace of a condition or a list. Before
    // the stack a brace only ends a function. With more open than the body of
    // the answer it ends something in a handler. The rest have a limit of
    // their own and take nothing from tags.
    const last = raw.trimEnd().at(-1);
    if (!inAnswer) return 0;
    if (last === '>') {
      if (++attempts > 128) return 0;
    } else if (
      last !== '}' ||
      open > 1 ||
      !inStack ||
      ++braces > 64
    )
      return 0;
    for (const suffix of ['</stack>)}', '</stack>}']) {
      if ((speculated += source.length) > maxSpeculated) return 0;
      if (spent > maxSpeculatedMs) return 0;
      const start = clock.now();
      let parsed: Statement[];
      try {
        parsed = parseBody(source + suffix);
      } catch {
        continue;
      } finally {
        spent += clock.now() - start;
      }
      const root = parsed.at(-1);
      if (root?.type !== 'FunctionDeclaration') continue;
      // The stack may be a value with a name. The answer returns one later.
      if (root.body.body.at(-1)?.type !== 'ReturnStatement') continue;
      compile(parsed, end, false);
      break;
    }
    return 0;
  };
}
