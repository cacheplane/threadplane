import { parse } from '@babel/parser';
import type { Node, Statement } from '@babel/types';
import { earlyControl, type EarlyControl } from './protocol';

function literal(v: Node) {
  if (
    v.type === 'StringLiteral' ||
    v.type === 'NumericLiteral' ||
    v.type === 'BooleanLiteral'
  )
    return v.value;
  if (
    v.type === 'UnaryExpression' &&
    v.operator === '-' &&
    v.argument.type === 'NumericLiteral'
  )
    return -v.argument.value;
  if (v.type === 'ArrayExpression')
    return v.elements.map((item) => {
      if (item?.type !== 'StringLiteral')
        throw Error('Expected literal choices');
      return item.value;
    });
  throw Error('Expected literal control options');
}

// Source describes values. Only this adapter knows which catalog node
// represents a domain or how the renderer encodes changes numerically.
function domain(args: Record<string, unknown>, legacy: boolean): EarlyControl {
  const { value, options } = args;
  if (!legacy && typeof value === 'boolean')
    return earlyControl.parse({
      ...args,
      type: 'toggle',
      value: Number(value),
    });
  if (!legacy && typeof value === 'string' && Array.isArray(options)) {
    const node = earlyControl.parse({
      ...args,
      type: 'select',
      value: options.indexOf(value),
    });
    if (node.type !== 'select' || node.options.some((s, i) => s !== options[i]))
      throw Error('Invalid choice label');
    return node;
  }
  return earlyControl.parse({ ...args, type: 'slider' });
}
function factory(node: EarlyControl, index: number) {
  const meta = JSON.stringify({ ...node, value: undefined }).slice(0, -1);
  const read = 's.initial' + index + '()';
  const write = 's.change' + index + '()';
  const choices =
    node.type === 'select' ? JSON.stringify(node.options) : undefined;
  const value = choices
    ? choices + '.indexOf(' + read + ')'
    : node.type === 'toggle'
    ? '(' + read + '===true?1:' + read + '===false?0:-1)'
    : read;
  const input = choices
    ? choices + '[x]'
    : node.type === 'toggle'
    ? 'x===1'
    : 'x';
  return (
    meta + ',value:' + value + ',onChange:x=>' + write + '(' + input + ')}'
  );
}
function read(body: Statement[], index: number) {
  const fn = body[0];
  if (
    fn?.type !== 'FunctionDeclaration' ||
    !fn.id ||
    !/^use[A-Z]/.test(fn.id.name) ||
    fn.async ||
    fn.generator ||
    fn.params.length ||
    fn.body.directives.length
  )
    throw Error('Expected a parameterless custom hook');
  const decl = fn.body.body[index];
  if (
    decl?.type !== 'VariableDeclaration' ||
    decl.kind !== 'const' ||
    decl.declarations.length !== 1
  )
    throw Error('Expected control declaration');
  const { id, init } = decl.declarations[0];
  if (
    id.type !== 'ArrayPattern' ||
    id.elements.length !== 2 ||
    !id.elements.every((e) => e?.type === 'Identifier') ||
    init?.type !== 'CallExpression' ||
    init.callee.type !== 'Identifier' ||
    !['useControl', 'useSlider'].includes(init.callee.name) ||
    init.arguments.length !== 1 ||
    init.arguments[0].type !== 'ObjectExpression'
  )
    throw Error('Expected a literal useControl declaration');
  const args = new Map<string, ReturnType<typeof literal>>();
  for (const p of init.arguments[0].properties) {
    if (
      p.type !== 'ObjectProperty' ||
      p.computed ||
      p.key.type !== 'Identifier' ||
      args.has(p.key.name) ||
      p.key.name === 'type'
    )
      throw Error('Invalid control options');
    args.set(p.key.name, literal(p.value));
  }
  const legacy = init.callee.name === 'useSlider';
  const node = domain(Object.fromEntries(args), legacy);
  return {
    init,
    name: fn.id.name,
    legacy,
    node,
    seed: JSON.stringify(args.get('value')),
    code: factory(node, index),
  };
}

// Parse only a complete declaration. The synthetic brace stays in Babel.
export function controlPrefix(block: string, index: number) {
  if (index >= 16) throw Error('Too many controls');
  const { body } = parse(block + '}', {
    sourceType: 'script',
    strictMode: true,
  }).program;
  const fn = body[0];
  if (
    body.length !== 1 ||
    fn?.type !== 'FunctionDeclaration' ||
    fn.body.body.length !== index + 1
  )
    throw Error('Expected leading control declarations');
  const { init, legacy, node, seed, code } = read(body, index);
  if (legacy && index !== 0)
    throw Error('Use useControl for multiple controls');
  const source = legacy
    ? 's=>{s.hooks(useState=>{const [initial0,change0]=useState(' +
      seed +
      ');return {initial0,change0}});return ()=>(' +
      code +
      ')}'
    : 's=>()=>(' + code + ')';
  return {
    source,
    end: init.end,
    code,
    early: legacy ? (true as const) : node,
  };
}
export function completeControls(
  body: Statement[],
  prefix: ReturnType<typeof controlPrefix>[]
) {
  const bindings = body[1];
  const call =
    bindings?.type === 'VariableDeclaration'
      ? bindings.declarations[0].init
      : undefined;
  if (
    body.length !== 2 ||
    call?.type !== 'CallExpression' ||
    call.callee.type !== 'Identifier' ||
    call.arguments.length
  )
    throw Error('Call the control hook once immediately after its definition');
  const name = call.callee.name;
  return prefix.map((p, i) => {
    const { init, seed, code, name: hook } = read(body, i);
    if (init.end !== p.end || code !== p.code || name !== hook)
      throw Error('Changed early control');
    return { init, seed };
  });
}
