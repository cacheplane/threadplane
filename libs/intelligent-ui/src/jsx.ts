import { parse } from '@babel/parser';
import type { Statement } from '@babel/types';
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
  if (
    tree?.type !== 'JSXElement' ||
    tree.openingElement.name.type !== 'JSXIdentifier' ||
    tree.openingElement.name.name !== 'stack' ||
    tree.openingElement.attributes.length
  )
    throw Error('Answer must return a stack');
  const children = tree.children.filter(
    (n) => n.type !== 'JSXText' || n.value.trim()
  );
  if (children.some((n) => n.type !== 'JSXElement'))
    throw Error('Use elements directly under the outer stack');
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
    opening: tree.openingElement.end,
  };
}

// Try closing only the outer stack and function. A speculative parse can
// publish real, complete children only. The actual closing syntax is mandatory.
export function jsxStream(
  publish: (program: Program, end: number) => void,
  language: 'original' | 'expanded' = 'expanded'
) {
  const policy = hookPolicy(true, true, language === 'expanded');
  let source = '',
    emitted = 0,
    revision = 0,
    header = '',
    attempts = 0;
  const ends: number[] = [];
  function compile(body: Statement[], end: number, final: boolean) {
    const { helpers, state, children, opening } = answer(body);
    if (
      !opening ||
      opening > source.length ||
      children.length < revision ||
      children.length > 32
    )
      throw Error('Invalid JSX structure');
    if (revision && source.slice(0, opening) !== header)
      throw Error('Changed JSX header');
    for (let i = 0; i < revision; i++)
      if (children[i].end !== ends[i]) throw Error('Changed JSX child');
    if (final && !children.length) throw Error('Empty JSX answer');
    for (const n of children.slice(revision)) {
      if (n.type !== 'JSXElement' || !n.end || n.end > source.length)
        throw Error('Incomplete JSX child');
      let setup = '';
      if (!revision) {
        header = source.slice(0, opening);
        setup = policy.components(helpers) + policy.logic(state, false);
      }
      const code =
        's=>{' + setup + '\nreturn ()=>s.view(' + policy.tree(n) + ')}';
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
        end
      );
    }
  }
  return (raw: string, end: number) => {
    if (raw.trim() === ':::') {
      compile(parseBody(source), end, true);
      return revision;
    }
    source += raw + '\n';
    if (
      !raw.trimEnd().endsWith('>') ||
      !source.includes('function Answer') ||
      ++attempts > 128
    )
      return 0;
    for (const suffix of ['</stack>)}', '</stack>}']) {
      let parsed: Statement[];
      try {
        parsed = parseBody(source + suffix);
      } catch {
        continue;
      }
      if (parsed.at(-1)?.type !== 'FunctionDeclaration') continue;
      compile(parsed, end, false);
      break;
    }
    return 0;
  };
}
