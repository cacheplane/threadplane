import { parse, parseExpression } from '@babel/parser';
import {
  maxProgramSize,
  maxSourceSize,
  programLength,
  type Program,
} from './protocol';
import { livePolicy } from './live-policy';
import { hookPolicy } from './hook-policy';
import { jsxStream } from './jsx';
import { controlPrefix, completeControls } from './early-control';
import { jsLiteral } from './js-literal';

const catalog = {
  button: ['label', 'disabled', 'onPress'],
  resource: ['name', 'args', 'debounceMs', 'refreshMs', 'dependsOn'],
  command: ['name', 'resource'],
  timer: ['command'],
  slider: ['label', 'min', 'max', 'value', 'onChange'],
  select: ['label', 'options', 'value', 'onChange'],
  toggle: ['label', 'value', 'onChange'],
  metric: ['label', 'value'],
  chart: ['kind', 'title', 'unit', 'points'],
  table: ['rows'],
  text: ['value'],
};

// Parse completed lines only. Trusted fixtures may copy expression ranges.
// Live input always goes through the restricted AST emitter.
function element(
  line: string,
  policy?: Pick<ReturnType<typeof livePolicy>, 'props'>,
  hooks = false
): string {
  const node = parseExpression(line, { plugins: ['jsx'] });
  if (node.type !== 'JSXElement' || !node.openingElement.selfClosing)
    throw Error('Expected a self-closing primitive');
  const { name, attributes } = node.openingElement;
  if (name.type !== 'JSXIdentifier' || !Object.hasOwn(catalog, name.name))
    throw Error('Unknown primitive');
  const required = new Set(catalog[name.name as keyof typeof catalog]);
  if (name.name === 'button' && !hooks) throw Error('Button requires hooks');
  if (hooks && ['resource', 'command', 'timer'].includes(name.name))
    throw Error('Expected a local component');
  const props = [`type:${jsLiteral(name.name)}`];
  for (const attr of attributes) {
    if (
      attr.type !== 'JSXAttribute' ||
      attr.name.type !== 'JSXIdentifier' ||
      !required.delete(attr.name.name)
    )
      throw Error('Unknown or duplicate prop');
    if (policy) continue;
    const value = attr.value;
    if (value?.type === 'StringLiteral')
      props.push(`${attr.name.name}:${jsLiteral(value.value)}`);
    else if (
      value?.type === 'JSXExpressionContainer' &&
      value.expression.type !== 'JSXEmptyExpression'
    ) {
      const expr = value.expression;
      if (expr.start == null || expr.end == null)
        throw Error('Missing expression range');
      props.push(`${attr.name.name}:(${line.slice(expr.start, expr.end)})`);
    } else throw Error('Expected a literal or expression');
  }
  if (name.name === 'resource') required.delete('dependsOn');
  if (name.name === 'button' && required.delete('disabled'))
    props.push('disabled:false');
  if (required.size) throw Error('Missing required prop');
  if (policy) props.push(...policy.props(node.openingElement));
  return `{${props.join(',')}}`;
}

// useState slots are positional within the sealed preamble. New children can
// only append, so their event indices remain stable for this answer.
function renderSource(logic: string, nodes: string[]): string {
  return `(initial => {
  "use strict";
  let state = initial;
  function render() {
    let slot = 0;
    function useState(seed) {
      const key = slot++;
      if (key >= state.length) state.push(seed);
      return [state[key], next => { state[key] = next }];
    }
    ${logic}
    return [${nodes.join(',\n')}];
  }
  let nodes = render();
  return (index, value) => {
    if (index >= 0) {
      nodes[index].onChange(value);
      nodes = render();
    }
    for (const node of nodes) {
      if (["slider", "select", "toggle"].includes(node.type) && typeof node.onChange !== "function") {
        throw Error("Missing change handler");
      }
    }
    return JSON.stringify({state,nodes});
  }
})`;
}

// Preserved for benchmarking the prior incremental runtime. It reruns all
// declarations and components on every input.
function bootstrap(logic: string, bindings: string, first: string) {
  return `(initial => {
  "use strict";
  const state = initial;
  function compute() {
    let slot = 0;
    function useState(seed) {
      const key = slot++;
      if (key >= state.length) state.push(seed);
      return [state[key], next => { state[key] = next }];
    }
    ${logic}
    return {${bindings}};
  }
  const factories = [${first}];
  let scope = compute();
  function build(factory) {
    const node = factory(scope);
    if (["slider","select","toggle"].includes(node.type) && typeof node.onChange !== "function") {
      throw Error("Missing change handler");
    }
    return node;
  }
  let nodes = factories.map(build);
  return (index, value) => {
    if (index === -2) {
      const node = build(value);
      factories.push(value);
      nodes.push(node);
      return JSON.stringify(node);
    }
    if (index >= 0) {
      nodes[index].onChange(value);
      scope = compute();
      nodes = factories.map(build);
    }
    return JSON.stringify({state,nodes});
  };
})`;
}

/**
 * Compile one explicitly designated UI region, never an arbitrary transcript.
 * Only 'recording' copies expressions of the source. It is for trusted
 * fixtures, so a caller has to ask for it.
 * `line` is where the child of a JSX answer ends, from 1.
 */
export function createCompiler(
  publish: (program: Program, sourceEnd: number, line?: number) => void,
  modeName:
    | 'recording'
    | 'live'
    | 'live-eager'
    | 'live-all'
    | 'live-full' = 'live',
  language: 'original' | 'expanded' = 'expanded',
  maxSource = maxSourceSize
) {
  const selective = modeName === 'live' || modeName === 'live-eager';
  const incremental = selective || modeName === 'live-all';
  const policy =
    modeName === 'recording' ? undefined : livePolicy(incremental, selective);
  let hooks: ReturnType<typeof hookPolicy> | undefined;
  const controls: ReturnType<typeof controlPrefix>[] = [];
  let hookLines = 0;
  let revision = 0,
    emitted = 0;
  let mode: 'start' | 'logic' | 'layout' | 'children' | 'done' = 'start';
  let pending = '',
    logic = '',
    block = '',
    derived = '',
    consumed = 0,
    size = 0,
    whole = false,
    closed = false;
  const nodes: string[] = [];
  let jsx: ReturnType<typeof jsxStream> | undefined;
  function line(raw: string) {
    consumed += raw.length + 1;
    const token = raw.trim();
    if (jsx) {
      revision = jsx(raw, consumed, whole);
      if (revision) {
        mode = 'done';
        jsx = undefined;
      }
      return;
    }
    if (!token) return;
    if (token === ':::jsx' && selective && mode === 'start') {
      jsx = jsxStream(publish, language);
      return;
    }
    if (token === ':::hooks' && selective && mode === 'start') {
      hooks = hookPolicy(modeName !== 'live-eager');
      mode = 'logic';
      return;
    }
    if (
      token === ':::logic' &&
      (mode === 'start' ||
        (policy && mode === 'children' && revision > 0 && !derived))
    ) {
      mode = 'logic';
      return;
    }
    if (mode === 'logic') {
      if (token !== ':::') {
        block += raw + '\n';
        if (
          hooks &&
          !logic &&
          ++hookLines === controls.length + 2 &&
          /^const\s*\[[^\]]+\]\s*=\s*use(?:Control|Slider)\s*\(/.test(token)
        ) {
          if (controls[0]?.early === true)
            throw Error('Use useControl for multiple controls');
          const control = controlPrefix(block, controls.length);
          controls.push(control);
          revision++;
          emitted += programLength(control);
          if (emitted > maxProgramSize) throw Error('Program too large');
          publish(
            {
              ...(revision === 1
                ? { kind: 'init', selective: true, hooks: true, atoms: true }
                : { kind: 'append' }),
              early: control.early,
              revision,
              source: control.source,
            },
            consumed
          );
        }
        return;
      }
      const parsed = parse(block, {
        sourceType: 'script',
        strictMode: true,
      }).program;
      const body = parsed.body;
      if (
        !hooks &&
        !body.every(
          (s) => s.type === 'VariableDeclaration' && s.kind === 'const'
        )
      )
        throw Error('Only const declarations in logic');
      if (policy && (parsed.directives.length || parsed.interpreter))
        throw Error('Unexpected logic');
      if (controls.length && hooks && !logic) {
        logic = hooks.logic(body, false, completeControls(body, controls));
        mode = 'layout';
      } else if (revision && policy) {
        // Attach pure calculations to the next component. Earlier controls
        // remain usable while the model writes the formulas.
        derived = (hooks ?? policy).logic(body, true);
        mode = 'children';
      } else {
        logic = hooks
          ? hooks.logic(body, false)
          : policy
          ? policy.logic(body)
          : block;
        mode = 'layout';
      }
      block = '';
      return;
    }
    if ((mode === 'layout' || mode === 'start') && token === '<stack>') {
      mode = 'children';
      return;
    }
    if (mode !== 'children') throw Error('Expected one stack');
    if (token === '</stack>') {
      if (controls.length && revision === controls.length)
        throw Error('Expected content after the early controls');
      if (derived) throw Error('Expected an element after calculations');
      mode = 'done';
      return;
    }
    if (revision >= 32) throw Error('Too many nodes');
    const node = element(token, hooks ?? policy, !!hooks);
    revision++;
    if (incremental && policy) {
      const factory = derived
        ? `s => {\n${derived}\nreturn ${node};\n}`
        : `s => (${node})`;
      const declarations = revision === 1 ? logic : derived;
      const source = selective
        ? declarations
          ? `s => {\n${declarations}\nreturn () => (${node});\n}`
          : `s => () => (${node})`
        : revision === 1
        ? bootstrap(logic, policy.bindings(), factory)
        : factory;
      const continuation =
        controls.length && revision === controls.length + 1
          ? 's=>{' + logic + '\nreturn ()=>(' + controls[0].code + ')}'
          : undefined;
      emitted += source.length + (continuation?.length ?? 0);
      if (emitted > maxProgramSize) throw Error('Program too large');
      publish(
        {
          kind: revision === 1 ? 'init' : 'append',
          revision,
          source,
          ...(continuation ? { continuation } : {}),
          ...(continuation && controls[0].early !== true
            ? { controlCount: controls.length }
            : {}),
          ...(selective && revision === 1 ? { selective: true as const } : {}),
          ...(hooks && revision === 1
            ? { hooks: true as const, atoms: true as const }
            : {}),
        },
        consumed
      );
    } else {
      if (derived) logic += '\n' + derived;
      nodes.push(node);
      publish(
        { kind: 'full', revision, source: renderSource(logic, nodes) },
        consumed
      );
    }
    derived = '';
  }
  function consume(chunk: string, last: boolean) {
    if (closed) throw Error('Compiler is closed');
    try {
      size += chunk.length;
      if (size > maxSource) throw Error('Region too large');
      const lines = (pending + chunk).split('\n');
      pending = last ? '' : lines.pop() ?? '';
      lines.forEach(line);
      if (last && (mode !== 'done' || revision === 0))
        throw Error('Truncated or empty region');
      closed = last;
    } catch (error) {
      closed = true;
      throw error;
    }
  }
  return {
    /** The rest comes at once, so nothing needs to be ready before the end. */
    whole() {
      whole = true;
    },
    push: (chunk: string) => consume(chunk, false),
    finish: () => consume('', true),
  };
}
