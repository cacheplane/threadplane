import type {
  Node,
  ObjectPattern,
  Statement,
  JSXOpeningElement,
} from '@babel/types';
import { jsxChildren, jsxElement } from './jsx-element';
import { mathCall, mathConstants, mathMethods, mathOfOne } from './js-math';
import { jsLiteral } from './js-literal';
import { notState } from './state-rule';

// Read a list or a string and return something new.
const readers = [
  'at',
  'charAt',
  'charCodeAt',
  'codePointAt',
  'endsWith',
  'every',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flat',
  'flatMap',
  'includes',
  'indexOf',
  'lastIndexOf',
  'padEnd',
  'reduceRight',
  'repeat',
  'some',
  'split',
  'startsWith',
  'substring',
  'toLowerCase',
  'toPrecision',
  'toUpperCase',
  'trim',
  'trimEnd',
  'trimStart',
];
// Only calls whose result is always text. A lookup such as find() can
// return a record with a field called "replace" or "trim".
const textResults = [
  'charAt', 'join', 'padEnd', 'padStart', 'repeat', 'replace', 'replaceAll',
  'substring', 'toFixed', 'toLocaleString', 'toLowerCase', 'toPrecision',
  'toString', 'toUpperCase', 'trim', 'trimEnd', 'trimStart',
];
// Unknown record keys still support fallbacks such as value.label ?? value.
const textMethods = new Set([
  ...textResults, 'at', 'charCodeAt', 'codePointAt', 'endsWith', 'includes',
  'indexOf', 'lastIndexOf', 'slice', 'split', 'startsWith',
]);
// Built-in functions of one value that only read it. As a value each one is
// wrapped, so a program never holds the built-in itself.
const functions = [
  'Boolean',
  'Number',
  'String',
  'isFinite',
  'isNaN',
  'parseFloat',
  'parseInt',
];
// The guest's own functions for days of the calendar.
const dates = ['addDays', 'daysBetween'];
const methods = new Map([
  ['Array', ['isArray']],
  [
    'Number',
    ['isFinite', 'isInteger', 'isNaN', 'isSafeInteger', 'parseFloat', 'parseInt'],
  ],
  ['Object', ['is']],
  ['String', ['fromCharCode']],
]);
const numberConstants = [
  'EPSILON',
  'MAX_SAFE_INTEGER',
  'MAX_VALUE',
  'MIN_SAFE_INTEGER',
  'MIN_VALUE',
  'NEGATIVE_INFINITY',
  'NaN',
  'POSITIVE_INFINITY',
];
// These return a new list. The guest sorts and turns a copy.
const copies = [
  'concat',
  'fill',
  'filter',
  'flat',
  'flatMap',
  'from',
  'map',
  'reverse',
  'slice',
  'sort',
  'split',
  'toReversed',
  'toSorted',
];
const turned = new Map([
  ['reverse', 'reverse'],
  ['sort', 'sort'],
  ['toReversed', 'reverse'],
  ['toSorted', 'sort'],
]);
/** Never a text, so an operator reads it in no time. */
function textless(n: Node): boolean {
  switch (n.type) {
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'UnaryExpression':
      return true;
    case 'BinaryExpression':
      return n.operator !== '+' || (textless(n.left) && textless(n.right));
    default:
      return false;
  }
}
// The options of toLocaleString the guest honors. Any other is refused, since
// leaving one out would print a different number.
const numberOptions = [
  'style',
  'currency',
  'minimumFractionDigits',
  'maximumFractionDigits',
  'maximumSignificantDigits',
  'minimumIntegerDigits',
  'notation',
  'signDisplay',
  'useGrouping',
];
/** `toLocaleString('en-US', {style: 'percent'})` as an options record. */
function numberStyle(args: Node[], read: (n: Node) => string) {
  const [, options] = args;
  if (!options) return '{}';
  if (options.type !== 'ObjectExpression')
    throw Error('Write the number format options in place');
  return (
    '{' +
    options.properties
      .map((p) => {
        if (
          p.type !== 'ObjectProperty' ||
          p.computed ||
          p.key.type !== 'Identifier'
        )
          throw Error('Expected number format options');
        if (!numberOptions.includes(p.key.name))
          throw Error('Unsupported number format option ' + p.key.name);
        return p.key.name + ':' + read(p.value);
      })
      .join(',') +
    '}'
  );
}

/** Note on an error where the innermost refused node is, as the parser does. */
function located(error: unknown, n: Node) {
  if (error instanceof Error && !('loc' in error))
    Object.assign(error, { loc: n.loc?.start });
  return error;
}

type Env = Map<string, string>;
/**
 * The names of a block, with a link to those around it. A copy of them for
 * each block takes seconds when a source has many of both.
 */
class Scope extends Map<string, string> {
  constructor(private readonly outer: Env) {
    super();
  }
  override get(name: string): string | undefined {
    return super.get(name) ?? this.outer.get(name);
  }
  override has(name: string) {
    return super.has(name) || this.outer.has(name);
  }
}

// A separate, opt-in language. Emit only known AST forms and compiler-owned
// identifiers. No arbitrary property access, global lookups or host callbacks.
export function hookPolicy(lowerLocals = true, jsx = false, expanded = false) {
  const helpers = new Map<string, string>();
  let defining = false;
  const names = new Map<string, string>();
  let sequence = 0;
  const early = new Map<Node, { index: number; seed: string }>();
  // No built-in property starts with a dollar sign, so a field the model
  // names can never be one. The guest's `s.at` relies on the same prefix.
  const field = (key: string) => '$' + key;
  // Lists made where they are declared, by compiler name. Each function has
  // its own: one of the answer is drawn already when a handler runs, so a
  // change there would be lost.
  let fresh = new Set<string>();
  function own<T>(body: () => T): T {
    const outer = fresh;
    fresh = new Set();
    const code = body();
    fresh = outer;
    return code;
  }
  const isFresh = (n: Node): boolean =>
    n.type === 'ArrayExpression' ||
    (n.type === 'ConditionalExpression' &&
      isFresh(n.consequent) &&
      isFresh(n.alternate)) ||
    (n.type === 'CallExpression' &&
      n.callee.type === 'MemberExpression' &&
      n.callee.property.type === 'Identifier' &&
      copies.includes(n.callee.property.name));
  const freshList = (n: Node, env: Env) => {
    const list = n.type === 'Identifier' ? env.get(n.name) : undefined;
    return list && fresh.has(list) ? list : undefined;
  };
  // What a const holds for certain, by compiler name. A list may be empty,
  // unless it is known to be filled, or nested: with objects or lists in it.
  type Held = 'object' | 'nested' | 'filled' | 'list';
  const holds = new Map<string, Held | undefined>();
  /** The state of each setter, by the compiler name of the setter. */
  const setters = new Map<string, string>();
  /** The compiler name of a value. The tree reads the same one from the scope. */
  const idOf = (n: Node, env: Env) =>
    (n.type === 'Identifier' &&
      env.get(n.name)?.replace(/^s\.(v\d+)\(\)$/, '$1')) ||
    '';
  /** What a function gives back when that is all it does. */
  function given(n: Node | undefined, depth = 0): Held | undefined {
    if (n?.type !== 'ArrowFunctionExpression') return undefined;
    const [only, more] =
      n.body.type === 'BlockStatement' ? n.body.body : [n.body];
    const value = only?.type === 'ReturnStatement' ? only.argument : only;
    // Its parameters can hide the names around it, so it knows none.
    return more || !value ? undefined : held(value, new Map(), depth + 1);
  }
  function held(n: Node, env: Env, depth = 0): Held | undefined {
    if (depth > 40) return undefined;
    const inner = (x: Node) => held(x, env, depth + 1);
    /** A list with one entry for each of another, or for each of a count. */
    const each = (from: Held | undefined, entry: Held | undefined) =>
      from !== 'filled' && from !== 'nested'
        ? 'list'
        : entry
        ? 'nested'
        : 'filled';
    const count = (x: Node | undefined) =>
      x?.type === 'NumericLiteral' && x.value > 0 ? 'filled' : 'list';
    switch (n.type) {
      case 'Identifier':
        return holds.get(idOf(n, env));
      case 'ObjectExpression':
        return 'object';
      case 'ConditionalExpression': {
        const kind = inner(n.consequent);
        return kind === inner(n.alternate) ? kind : undefined;
      }
      case 'ArrayExpression': {
        const kinds = n.elements.map((x) => {
          if (x?.type !== 'SpreadElement') return x && inner(x) ? 'nested' : 'filled';
          return inner(x.argument);
        });
        return kinds.includes('nested')
          ? 'nested'
          : kinds.includes('filled')
          ? 'filled'
          : 'list';
      }
      case 'CallExpression': {
        const { callee, arguments: args } = n;
        if (
          callee.type !== 'MemberExpression' ||
          callee.property.type !== 'Identifier'
        )
          return undefined;
        const { object, property } = callee;
        if (property.name === 'map') return each(inner(object), given(args[0], depth));
        if (property.name === 'from' && builtIn(object, env) === 'Array') {
          const [from] = args;
          const [size] = from?.type === 'ObjectExpression' ? from.properties : [];
          return each(
            size?.type === 'ObjectProperty' ? count(size.value) : from && inner(from),
            given(args[1], depth)
          );
        }
        if (
          property.name === 'fill' &&
          (object.type === 'CallExpression' || object.type === 'NewExpression') &&
          builtIn(object.callee, env) === 'Array'
        )
          return each(count(object.arguments[0]), args[0] && inner(args[0]));
      }
    }
    return undefined;
  }
  /** Refuse what a state is given when the source shows that it cannot hold it. */
  function check(state: string, value: Node | undefined, env: Env) {
    const kind = value && (given(value) ?? held(value, env));
    if (kind === 'object' || kind === 'nested')
      throw Error(state + ' ' + notState[kind]);
  }
  /** The name of a built-in, unless the program has a value of that name. */
  const builtIn = (n: Node, env: Env) =>
    expanded &&
    n.type === 'Identifier' &&
    !env.has(n.name) &&
    !helpers.has(n.name)
      ? n.name
      : '';
  /** Whether this is a name of the language, which the program did not take. */
  const isOwn = (n: Node, name: string, env: Env) =>
    n.type === 'Identifier' &&
    n.name === name &&
    !env.has(name) &&
    !helpers.has(name);
  function knownText(n: Node, env: Env) {
    if (n.type === 'StringLiteral' || n.type === 'TemplateLiteral') return true;
    if (n.type !== 'CallExpression') return false;
    const { callee } = n;
    return isOwn(callee, 'String', env) ||
      (callee.type === 'MemberExpression' && !callee.computed &&
        callee.property.type === 'Identifier' && textResults.includes(callee.property.name));
  }
  // Capture free lexical bindings while emitting a pure initializer. Names
  // introduced by callbacks have fresh compiler IDs, even when shadowed.
  type Capture = { outer: Env; inputs: string[]; safe: boolean };
  let capture: Capture | undefined;
  const renderScopes = new WeakSet<Env>();
  const hookArrows = new WeakSet<Node>();
  const callbacks = new WeakSet<Node>();
  // Cache scalar results. A newly allocated list/object used as an effect
  // dependency must keep normal JS identity even when its contents match.
  function shareable(n: Node, env: Env, depth = 0): boolean {
    if (depth > 40) return false;
    switch (n.type) {
      case 'ConditionalExpression':
        return (
          shareable(n.consequent, env, depth + 1) &&
          shareable(n.alternate, env, depth + 1)
        );
      case 'LogicalExpression':
        return (
          shareable(n.left, env, depth + 1) &&
          shareable(n.right, env, depth + 1)
        );
      case 'CallExpression': {
        const c = n.callee;
        if (c.type === 'Identifier') return isOwn(c, 'String', env);
        if (c.type !== 'MemberExpression' || c.property.type !== 'Identifier')
          return false;
        if (isOwn(c.object, 'Math', env)) return true;
        if (c.property.name === 'reduce') {
          // The accumulator may itself be a new array, including the
          // initial value when the collection is empty.
          const [fn, seed] = n.arguments;
          return (
            fn?.type === 'ArrowFunctionExpression' &&
            ['BinaryExpression', 'UnaryExpression', 'TemplateLiteral'].includes(
              fn.body.type
            ) &&
            !!seed &&
            shareable(seed, env, depth + 1)
          );
        }
        return ['join', 'padStart', 'toFixed', 'toLocaleString'].includes(
          c.property.name
        );
      }
      case 'MemberExpression':
        // A length is a number. A field can hold a list or a function.
        return (
          !n.computed &&
          n.property.type === 'Identifier' &&
          n.property.name === 'length'
        );
      case 'Identifier':
      case 'NumericLiteral':
      case 'BooleanLiteral':
      case 'StringLiteral':
      case 'BinaryExpression':
      case 'UnaryExpression':
      case 'TemplateLiteral':
        return true;
      default:
        return false;
    }
  }
  if (lowerLocals) renderScopes.add(names);
  function local(init: Node, env: Env, depth: number): string | undefined {
    if (
      !renderScopes.has(env) ||
      capture ||
      init.type === 'Identifier' ||
      !shareable(init, env)
    )
      return;
    const plan: Capture = { outer: env, inputs: [], safe: true };
    capture = plan;
    let code: string;
    try {
      code = expr(init, env, depth);
    } finally {
      capture = undefined;
    }
    if (!plan.safe || plan.inputs.length > 30) return;
    if (!plan.inputs.length) return code;
    return (
      's.local(' +
      sequence +
      ',[' +
      plan.inputs.join(',') +
      '],reads=>[' +
      code +
      ',reads])'
    );
  }
  function bind(env: Env, n: Node | null | undefined) {
    if (n?.type !== 'Identifier') throw Error('Expected a name');
    // A program may use any other name of the language for something of its own.
    if (['useState', 'useEffect'].includes(n.name))
      throw Error(n.name + ' is a word of the language: choose another name');
    const id = 'v' + sequence++;
    env.set(n.name, id);
    return id;
  }
  /** A pattern as a message names it: `[name, , {…}]`. */
  function written(n: Node) {
    if (n.type === 'ArrayPattern')
      return (
        '[' +
        n.elements
          .map((x) => (x?.type === 'Identifier' ? x.name : x ? '…' : ''))
          .join(', ') +
        ']'
      );
    if (n.type !== 'ObjectPattern') return '';
    const fields = n.properties.map((p) =>
      p.type !== 'ObjectProperty'
        ? '…'
        : p.key.type === 'Identifier'
        ? p.key.name
        : p.key.type === 'StringLiteral'
        ? p.key.value
        : '…'
    );
    return '{' + fields.join(', ') + '}';
  }
  /** The value that a pattern takes apart, or a message that names the pattern. */
  const apart = (n: Node, value: string, before = '') =>
    (n.type === 'ArrayPattern' ? 's.entries(' : 's.fields(') +
    value +
    ',' +
    jsLiteral(before + written(n)) +
    ')';
  /**
   * What a const or a function takes: a name, or a list or a record taken
   * apart, as deep as it is written. Every name in it goes through `bind`.
   */
  function pattern(n: Node | null | undefined, env: Env, depth = 0): string {
    if (!expanded || depth > 8) return bind(env, n);
    const child = (x: Node) => taken(x, env, depth + 1);
    switch (n?.type) {
      case 'ArrayPattern':
        return '[' + n.elements.map((x) => (x ? child(x) : '')).join(',') + ']';
      case 'ObjectPattern':
        return fieldsOf(n, child);
      case 'AssignmentPattern':
        // The names before it can be read here, as in JavaScript.
        return pattern(n.left, env, depth + 1) + '=' + expr(n.right, env, depth);
      case 'RestElement':
        // A copy that no step is counted for, unless a const makes it.
        throw Error(
          'Take the rest of a list in a const of its own, or with .slice'
        );
    }
    return bind(env, n);
  }
  /** A pattern inside another, or of a function. Without a value it says so. */
  function taken(n: Node, env: Env, depth = 0) {
    const code = pattern(n, env, depth);
    return n.type === 'ArrayPattern' || n.type === 'ObjectPattern'
      ? code + '=' + apart(n, 'undefined')
      : code;
  }
  function expr(n: Node | null | undefined, env: Env, depth = 0): string {
    if (!n || depth > 40) throw Error('Invalid hook expression');
    try {
      return emit(n, env, depth);
    } catch (error) {
      throw located(error, n);
    }
  }
  function emit(n: Node, env: Env, depth: number): string {
    const child = (x: Node | null | undefined) => expr(x, env, depth + 1);
    // What an operator reads may be a long text. The guest makes it pay.
    const read = (x: Node) => (textless(x) ? child(x) : 'read(' + child(x) + ')');
    switch (n.type) {
      case 'JSXElement':
        if (!jsx) break;
        if (capture) capture.safe = false;
        return jsxElement(
          n,
          child,
          (name) =>
            /^[$A-Z]/.test(name) && helpers.has(name)
              ? env.get(name)
              : undefined,
          field,
          (value) => setters.has(idOf(value, env))
        );
      case 'JSXFragment':
        if (!jsx || !expanded) break;
        if (capture) capture.safe = false;
        return '[' + jsxChildren(n.children, child).join(',') + ']';
      case 'StringLiteral':
      case 'NumericLiteral':
      case 'BooleanLiteral':
        return jsLiteral(n.value);
      case 'NullLiteral':
        if (!expanded) break;
        return 'null';
      case 'SpreadElement':
        // Only lists reach here, from a list literal or an argument list.
        if (!expanded) break;
        return '...spread(' + child(n.argument) + ')';
      case 'Identifier': {
        const name = builtIn(n, env);
        if (['undefined', 'Infinity', 'NaN'].includes(name)) return name;
        if (functions.includes(name)) return '(x=>' + name + '(read(x)))';
        if (dates.includes(name)) return '((x,n)=>s.' + name + '(x,n))';
        // Earlier file-level helpers live in the init factory. Appended
        // children instead resolve their stable s.componentN bindings.
        const v = env.get(n.name) ?? helpers.get(n.name);
        if (!v)
          throw Error(
            'Unbound name ' + n.name + ' at line ' + n.loc?.start.line
          );
        if (capture?.outer.get(n.name) === v) {
          let i = capture.inputs.indexOf(v);
          if (i < 0) i = capture.inputs.push(v) - 1;
          // Record only reads on the taken branch. In a map or filter,
          // this avoids a helper call on every element of the collection.
          return '((reads|=' + (1 << i) + '),' + v + ')';
        }
        return v;
      }
      case 'ArrayExpression':
        return '[' + n.elements.map(child).join(',') + ']';
      case 'ObjectExpression':
        return (
          '({' +
          n.properties
            .map((p) => {
              const key = keyOf(p);
              if (!key || p.type !== 'ObjectProperty')
                throw Error('Expected named fields');
              return key + ':' + child(p.value);
            })
            .join(',') +
          '})'
        );
      case 'TemplateLiteral': {
        const parts = n.quasis.flatMap((q, i) => [
          jsLiteral(q.value.cooked),
          ...n.expressions.slice(i, i + 1).map(child),
        ]);
        return '[' + parts.join(',') + '].reduce(add)';
      }
      case 'UnaryExpression':
        if (n.operator === '!') return '(!' + child(n.argument) + ')';
        if (n.operator === '-' || n.operator === '+')
          return '(' + n.operator + ' ' + read(n.argument) + ')';
        break;
      case 'BinaryExpression':
      case 'LogicalExpression':
        if (n.operator === '+' && !(textless(n.left) && textless(n.right)))
          return 'add(' + child(n.left) + ',' + child(n.right) + ')';
        if (['&&', '||', '??', '+'].includes(n.operator))
          return (
            '(' + child(n.left) + ' ' + n.operator + ' ' + child(n.right) + ')'
          );
        // Texts are compared up to the end of one of them at most.
        if (['===', '!=='].includes(n.operator))
          return (
            '(' + read(n.left) + ' ' + n.operator + ' ' + child(n.right) + ')'
          );
        if (['-', '*', '/', '%', '**', '<', '>', '<=', '>='].includes(n.operator))
          return (
            '(' + read(n.left) + ' ' + n.operator + ' ' + read(n.right) + ')'
          );
        break;
      case 'ConditionalExpression':
        return (
          '(' +
          child(n.test) +
          '?' +
          child(n.consequent) +
          ':' +
          child(n.alternate) +
          ')'
        );
      case 'ArrowFunctionExpression': {
        if (n.async) break;
        if (capture && (!callbacks.has(n) || n.body.type === 'BlockStatement'))
          capture.safe = false;
        const scope = new Scope(env);
        const { body } = n;
        if (hookArrows.has(n)) renderScopes.add(scope);
        const params = n.params.map((p) => {
          if (expanded) return taken(p, scope);
          // Allow flat tuples in JSX list callbacks. Every name still goes
          // through bind. Defaults, nested patterns and rest stay unsupported.
          if (jsx && p.type === 'ArrayPattern' && p.elements.length <= 16) {
            return (
              '[' + p.elements.map((item) => bind(scope, item)).join(',') + ']'
            );
          }
          return bind(scope, p);
        });
        return (
          '((' +
          params.join(',') +
          ')=>' +
          own(() =>
            body.type === 'BlockStatement'
              ? block(body.body, scope, depth + 1)
              : expr(body, scope, depth + 1)
          ) +
          ')'
        );
      }
      case 'MemberExpression':
        if (
          expanded &&
          !n.computed &&
          isOwn(n.object, 'Math', env) &&
          n.property.type === 'Identifier' &&
          mathConstants.includes(n.property.name)
        )
          return 'Math.' + n.property.name;
        if (!n.computed && n.property.type === 'Identifier') {
          const { name } = n.property;
          // Calls are emitted separately. Reading a bare method as a record
          // field here would silently turn a label like n.toFixed(1).replace
          // into undefined, even when the label is behind a conditional.
          if (expanded && textMethods.has(name) && knownText(n.object, env))
            throw Error(
              'Text has no field .' + name +
              '. Use the text directly or call a supported method at line ' +
              n.property.loc?.start.line
            );
          const object = builtIn(n.object, env);
          if (object === 'Number' && numberConstants.includes(name))
            return 'Number.' + name;
          const call =
            object === 'Math' && mathOfOne.includes(name)
              ? mathCall(name)
              : object !== 'Object' && methods.get(object)?.includes(name)
              ? object + '.' + name
              : undefined;
          if (call) return '(x=>' + call + '(read(x)))';
          // Its other properties are no fields of a record.
          if (functions.includes(object)) break;
        }
        if (n.computed && expanded)
          return 's.at(' + child(n.object) + ',' + child(n.property) + ')';
        if (n.computed)
          return '(' + child(n.object) + ')[+' + '(' + child(n.property) + ')]';
        if (n.property.type === 'Identifier' && n.property.name === 'length')
          return expanded
            ? 's.size(' + child(n.object) + ')'
            : '(' + child(n.object) + ').length';
        // A field of a record the file made. Every field has a compiler-owned
        // name on both sides, so no built-in property can be reached.
        if (
          expanded &&
          n.property.type === 'Identifier' &&
          !isOwn(n.object, 'Math', env) &&
          !isOwn(n.object, 'clock', env)
        )
          return '(' + child(n.object) + ').' + field(n.property.name);
        break;
      case 'CallExpression': {
        const c = n.callee;
        const args = () => n.arguments.map(child).join(',');
        const numbers = () =>
          n.arguments
            .map((x) =>
              x.type === 'SpreadElement'
                ? '...Array.from(spread(' + child(x.argument) + '),read)'
                : read(x)
            )
            .join(',');
        if (c.type === 'Identifier') {
          if (isOwn(c, 'String', env)) return 'String(' + args() + ')';
          if (dates.includes(builtIn(c, env)))
            return 's.' + c.name + '(' + args() + ')';
          if (functions.includes(builtIn(c, env)))
            return c.name + '(' + numbers() + ')';
          if (capture) capture.safe = false;
          const state = setters.get(idOf(c, env));
          if (state) check(state, n.arguments[0], env);
          return child(c) + '(' + args() + ')';
        }
        if (
          c.type !== 'MemberExpression' ||
          c.computed ||
          c.property.type !== 'Identifier'
        )
          break;
        const m = c.property.name;
        // Say that it is the pattern, not the method called on it.
        if (c.object.type === 'RegExpLiteral') return child(c.object);
        const object = builtIn(c.object, env);
        if (methods.get(object)?.includes(m))
          return object + '.' + m + '(' + numbers() + ')';
        if (expanded && m === 'toLocaleString')
          return (
            's.format(' +
            child(c.object) +
            ',' +
            numberStyle(n.arguments, child) +
            ')'
          );
        if (expanded && m === 'toString' && n.arguments.length <= 1) {
          // Numeric formatting only. No reflection on guest functions.
          return (
            '((value)=>{if(typeof value!=="number")throw Error("Expected number");return value})(' +
            child(c.object) +
            ').' +
            m +
            '(' +
            args() +
            ')'
          );
        }
        if (expanded && !env.has('Array') && !helpers.has('Array')) {
          // Only fresh, bounded sequences. Never expose Array itself or
          // allow .fill on an existing array (including a state value).
          const base = c.object;
          const length = (size: Node | undefined) =>
            '((n)=>{if(!Number.isInteger(n)||n<0||n>512)throw Error("Invalid sequence length: a new list has 0 to 512 entries, and this asks for "+read(n));return n})(' +
            child(size) +
            ')';
          if (
            m === 'fill' &&
            (base.type === 'CallExpression' || base.type === 'NewExpression') &&
            base.callee.type === 'Identifier' &&
            base.callee.name === 'Array' &&
            base.arguments.length === 1 &&
            n.arguments.length === 1
          ) {
            return (
              'Array(' +
              length(base.arguments[0]) +
              ').fill(' +
              child(n.arguments[0]) +
              ')'
            );
          }
          if (
            m === 'from' &&
            base.type === 'Identifier' &&
            base.name === 'Array' &&
            (n.arguments.length === 2 || n.arguments.length === 1)
          ) {
            const [options, mapper] = n.arguments;
            const prop =
              options.type === 'ObjectExpression' &&
              options.properties.length === 1
                ? options.properties[0]
                : undefined;
            if (
              prop?.type === 'ObjectProperty' &&
              !prop.computed &&
              prop.key.type === 'Identifier' &&
              prop.key.name === 'length' &&
              (!mapper ||
                mapper.type === 'ArrowFunctionExpression' ||
                mapper.type === 'Identifier')
            ) {
              return (
                'Array.from({length:' +
                length(prop.value) +
                '}' +
                (mapper ? ',' + child(mapper) : '') +
                ')'
              );
            }
            // A copy of a list, or the letters of a text.
            if (options.type !== 'ObjectExpression')
              return (
                '[...spread(' +
                child(options) +
                ')]' +
                (mapper ? '.map(' + child(mapper) + ')' : '')
              );
          }
        }
        if (capture && m === 'every') capture.safe = false;
        if (capture && ['filter', 'map', 'reduce'].includes(m)) {
          const callback = n.arguments[0];
          if (callback?.type !== 'ArrowFunctionExpression')
            capture.safe = false;
          else callbacks.add(callback);
        }
        if (
          isOwn(c.object, 'Math', env) &&
          ((expanded && mathMethods.includes(m)) ||
            [
              'round',
              'floor',
              'ceil',
              'min',
              'max',
              'abs',
              'sqrt',
              'pow',
            ].includes(m))
        )
          return mathCall(m) + '(' + numbers() + ')';
        const [ms, callback] = n.arguments;
        if (
          m === 'every' &&
          // A time of day or a count of ticks may have the name as well. The
          // method of a list takes no number, so with one it is the clock.
          (isOwn(c.object, 'clock', env) ||
            (c.object.type === 'Identifier' &&
              c.object.name === 'clock' &&
              ms?.type === 'NumericLiteral'))
        ) {
          if (
            n.arguments.length !== 2 ||
            ms.type !== 'NumericLiteral' ||
            !Number.isInteger(ms.value) ||
            ms.value < 50 ||
            ms.value > 60000 ||
            callback.type !== 'ArrowFunctionExpression'
          )
            throw Error('Invalid interval');
          return 'clock.every(' + args() + ')';
        }
        if (
          [
            'concat',
            'slice',
            'map',
            'join',
            'padStart',
            'toFixed',
            'filter',
            'reduce',
          ].includes(m)
        )
          return '(' + child(c.object) + ').' + m + '(' + args() + ')';
        // These change the list they are called on. State and earlier results
        // must not move, so they work on a copy, as in the other hooks code.
        if (expanded && turned.has(m))
          return (
            '(' + child(c.object) + ').slice().' + turned.get(m) + '(' + args() + ')'
          );
        if (expanded && (m === 'replace' || m === 'replaceAll')) {
          if (n.arguments.length !== 2) throw Error('Expected two texts');
          return 's.swap(' + child(c.object) + ',' + args() + ',' + (m !== 'replace') + ')';
        }
        if (expanded && readers.includes(m))
          return '(' + child(c.object) + ').' + m + '(' + args() + ')';
        throw Error(
          'Unsupported method .' + m + ' at line ' + n.loc?.start.line
        );
      }
      case 'RegExpLiteral':
        throw Error(
          'Regular expressions are not supported, use texts at line ' +
            n.loc?.start.line
        );
      case 'AssignmentExpression':
      case 'UpdateExpression':
        if (!expanded) break;
        throw Error(
          'Change state with its setter. Only a statement can assign, and only to an entry of a list made in the same function, such as const next = list.slice() at line ' +
            n.loc?.start.line
        );
    }
    throw Error(
      'Unsupported hook expression ' + n.type + ' at line ' + n.loc?.start.line
    );
  }
  /** The compiler's name for a field, or nothing for one that has no plain name. */
  function keyOf(p: Node) {
    if (p.type !== 'ObjectProperty' || p.computed) return undefined;
    const { key } = p;
    if (key.type === 'Identifier') return field(key.name);
    return expanded &&
      (key.type === 'StringLiteral' || key.type === 'NumericLiteral')
      ? jsLiteral(field(String(key.value)))
      : undefined;
  }
  /** `{name, price: cost}` as compiler-owned fields and fresh local names. */
  function fieldsOf(p: ObjectPattern, name: (x: Node) => string) {
    return (
      '{' +
      p.properties
        .map((prop) => {
          const key = keyOf(prop);
          if (!key || prop.type !== 'ObjectProperty')
            throw Error('Name each field to take from a record');
          return key + ':' + name(prop.value);
        })
        .join(',') +
      '}'
    );
  }
  /**
   * `next[i] = x`, `next[i] += x`, `next[i]++` or `next.push(x)` on a list made
   * in the same function. Undefined for a list from elsewhere, which may be
   * state or a value that is drawn already.
   */
  function write(n: Node, env: Env, read: (x: Node) => string) {
    const put = (list: string, key: string, value: string) =>
      's.put(' + list + ',' + key + ',old=>(' + value + '));';
    if (n.type === 'CallExpression') {
      const { callee } = n;
      if (
        callee.type !== 'MemberExpression' ||
        callee.computed ||
        callee.property.type !== 'Identifier' ||
        callee.property.name !== 'push' ||
        !n.arguments.length ||
        n.arguments.some((x) => x.type === 'SpreadElement')
      )
        return;
      const list = freshList(callee.object, env);
      if (list) holds.delete(list);
      // Every value is known before the first one changes the list.
      return (
        list &&
        'for(const x of [' +
          n.arguments.map(read).join(',') +
          '])' +
          put(list, list + '.length', 'x')
      );
    }
    const target =
      n.type === 'AssignmentExpression'
        ? n.left
        : n.type === 'UpdateExpression'
        ? n.argument
        : undefined;
    if (target?.type !== 'MemberExpression' || !target.computed) return;
    const list = freshList(target.object, env);
    if (!list) return;
    holds.delete(list);
    const key = read(target.property);
    if (n.type === 'UpdateExpression')
      return put(list, key, '+read(old)' + n.operator[0] + '1');
    if (n.type !== 'AssignmentExpression') return;
    const value = read(n.right);
    if (n.operator === '=') return put(list, key, value);
    if (n.operator === '+=') return put(list, key, 'add(old,' + value + ')');
    if (['-=', '*=', '/=', '%=', '**='].includes(n.operator))
      return put(
        list,
        key,
        'read(old)' + n.operator.slice(0, -1) + 'read(' + value + ')'
      );
    return;
  }
  function block(body: Statement[], env: Env, d: number): string {
    if (d > 40) throw Error('Block too deep');
    return '{' + body.map((n) => statement(n, env, d + 1)).join('\n') + '}';
  }
  function statement(n: Statement, env: Env, d: number): string {
    if (d > 40) throw Error('Block too deep');
    try {
      return emitStatement(n, env, d);
    } catch (error) {
      throw located(error, n);
    }
  }
  function emitStatement(n: Statement, env: Env, d: number): string {
    const read = (x: Node) => expr(x, env, d + 1);
    switch (n.type) {
      case 'BlockStatement':
        return block(n.body, new Scope(env), d + 1);
      case 'IfStatement':
        return (
          'if(' +
          read(n.test) +
          '){' +
          statement(n.consequent, new Scope(env), d + 1) +
          '}' +
          (n.alternate
            ? 'else{' + statement(n.alternate, new Scope(env), d + 1) + '}'
            : '')
        );
      case 'ReturnStatement':
        return n.argument ? 'return ' + read(n.argument) + ';' : 'return;';
      case 'FunctionDeclaration': {
        if (n.generator || n.async) break;
        const id = bind(env, n.id),
          scope = new Scope(env);
        if (renderScopes.has(env) && n.id && /^use[A-Z]/.test(n.id.name))
          renderScopes.add(scope);
        const params = n.params.map((p) => {
          if (!expanded && jsx && p.type === 'ObjectPattern')
            return fieldsOf(p, (x) => bind(scope, x));
          return taken(p, scope);
        });
        return (
          'function ' +
          id +
          '(' +
          params.join(',') +
          ')' +
          own(() => block(n.body.body, scope, d + 1))
        );
      }
      case 'VariableDeclaration': {
        if (n.kind !== 'const' || n.declarations.length !== 1) break;
        const { id, init } = n.declarations[0];
        if (!init) break;
        const control = early.get(init);
        if (control && id.type === 'ArrayPattern') {
          const ids = id.elements.map((x) => bind(env, x)).join(',');
          const cell = 'controls[' + control.index + ']';
          return (
            'if(' +
            cell +
            ')throw Error("Repeated control");const [' +
            ids +
            ']=' +
            cell +
            '=useState(' +
            control.seed +
            ');'
          );
        }
        if (
          id.type === 'ArrayPattern' &&
          (id.elements.length === 2 ||
            (expanded && id.elements.length === 1)) &&
          init.type === 'CallExpression' &&
          init.callee.type === 'Identifier' &&
          init.callee.name === 'useState' &&
          init.arguments.length === 1
        ) {
          if (defining) throw Error('State belongs in Answer');
          const [value] = init.arguments;
          const [state, setter] = id.elements;
          const name = state?.type === 'Identifier' ? state.name : 'A state';
          check(name, value, env);
          const seed = read(value);
          const ids = id.elements.map((x) => bind(env, x));
          if (setter) setters.set(ids[1], name);
          return (
            'const [' +
            ids.join(',') +
            ']=useState(' +
            seed +
            ',' +
            jsLiteral(name) +
            ');'
          );
        }
        if (
          renderScopes.has(env) &&
          id.type === 'Identifier' &&
          /^use[A-Z]/.test(id.name) &&
          init.type === 'ArrowFunctionExpression'
        )
          hookArrows.add(init);
        const kind = held(init, env);
        // A function can call itself by its name.
        const self =
          id.type === 'Identifier' && init.type === 'ArrowFunctionExpression'
            ? bind(env, id)
            : undefined;
        const value =
          (id.type === 'Identifier' ? local(init, env, d + 1) : undefined) ??
          read(init);
        if (id.type === 'Identifier') {
          const name = self ?? bind(env, id);
          holds.set(name, kind);
          if (isFresh(init)) fresh.add(name);
          return 'const ' + name + '=' + value + ';';
        }
        if (id.type === 'ObjectPattern')
          return (
            'const ' +
            fieldsOf(id, (x) => taken(x, env, 1)) +
            '=' +
            (expanded ? apart(id, value, 'const ') : value) +
            ';'
          );
        if (expanded && id.type === 'ArrayPattern') {
          const last = id.elements.at(-1);
          const rest = last?.type === 'RestElement' ? last : undefined;
          const names = id.elements
            .slice(0, rest ? -1 : undefined)
            .map((x) => (x ? taken(x, env, 1) : ''));
          if (rest) {
            // `s.entries` counts the steps of this copy, a list of its own.
            const copy = bind(env, rest.argument);
            fresh.add(copy);
            names.push('...' + copy);
          }
          return (
            'const [' + names.join(',') + ']=' + apart(id, value, 'const ') + ';'
          );
        }
        break;
      }
      case 'ExpressionStatement': {
        const x = n.expression;
        if (
          x.type === 'CallExpression' &&
          x.callee.type === 'Identifier' &&
          x.callee.name === 'useEffect'
        ) {
          if (
            x.arguments.length !== 2 ||
            x.arguments[0].type !== 'ArrowFunctionExpression' ||
            x.arguments[1].type !== 'ArrayExpression'
          )
            throw Error('Expected effect callback and dependencies');
          if (defining) throw Error('Effects belong in Answer');
          return 'useEffect(' + x.arguments.map(read).join(',') + ');';
        }
        // Sorting for its effect. A list made in this function may change in
        // place. Any other may be state, and a sorted copy would be lost.
        if (
          expanded &&
          x.type === 'CallExpression' &&
          x.callee.type === 'MemberExpression' &&
          !x.callee.computed &&
          x.callee.property.type === 'Identifier' &&
          ['sort', 'reverse'].includes(x.callee.property.name)
        ) {
          const { object, property } = x.callee;
          const list = freshList(object, env);
          if (!list)
            throw Error(
              'Use the list that .' +
                property.name +
                ' returns at line ' +
                n.loc?.start.line
            );
          return list + '.' + property.name + '(' + x.arguments.map(read).join(',') + ');';
        }
        return (expanded && write(x, env, read)) || read(x) + ';';
      }
    }
    throw Error(
      'Unsupported hook statement ' + n.type + ' at line ' + n.loc?.start.line
    );
  }
  function handler(n: Node): boolean {
    return (
      n.type === 'Identifier' ||
      n.type === 'ArrowFunctionExpression' ||
      (n.type === 'ConditionalExpression' &&
        handler(n.consequent) &&
        handler(n.alternate))
    );
  }
  const scope = new Map<string, string>();
  return {
    components(body: Statement[]) {
      defining = true;
      let code = '';
      for (const n of body) {
        if (
          n.type !== 'FunctionDeclaration' ||
          !n.id ||
          (!expanded && !/^[$A-Z]/.test(n.id.name)) ||
          n.id.name === 'Answer' ||
          helpers.has(n.id.name) ||
          n.body.directives.length
        )
          throw Error('Expected a named JSX component');
        code += statement(n, helpers, 0) + '\n';
        const id = helpers.get(n.id.name);
        const key = 's.component' + helpers.size;
        code += key + '=' + id + ';\n';
        scope.set(n.id.name, key);
      }
      defining = false;
      return code;
    },
    tree(n: Node) {
      return expr(n, scope);
    },
    logic(
      body: Statement[],
      deferred: boolean,
      controls: { init: Node; seed: string }[] = []
    ) {
      if (deferred) {
        return body
          .map((n) => {
            if (
              n.type !== 'VariableDeclaration' ||
              n.kind !== 'const' ||
              n.declarations.length !== 1
            )
              throw Error('Expected derived const');
            const { id, init } = n.declarations[0];
            if (id.type !== 'Identifier' || scope.has(id.name) || !init)
              throw Error('Invalid derived binding');
            const value = expr(init, scope);
            const key = 'v' + sequence++;
            scope.set(id.name, 's.' + key + '()');
            return 's.derive("' + key + '",()=>' + value + ');';
          })
          .join('\n');
      }
      controls.forEach(({ init, seed }, index) =>
        early.set(init, { index, seed })
      );
      const declarations = body.map((n) => statement(n, names, 0)).join('\n');
      for (const [key, v] of names) scope.set(key, 's.' + v + '()');
      return (
        's.hooks((useState,useEffect,clock)=>{\n' +
        (controls.length ? 'const controls=[];' : '') +
        declarations +
        '\nreturn {' +
        controls
          .map(
            (_, i) =>
              'initial' +
              i +
              ':controls[' +
              i +
              '][0],change' +
              i +
              ':controls[' +
              i +
              '][1],'
          )
          .join('') +
        [...names.values()].join(',') +
        '};});'
      );
    },
    props(element: JSXOpeningElement) {
      return element.attributes.map((attr) => {
        if (
          attr.type !== 'JSXAttribute' ||
          attr.name.type !== 'JSXIdentifier' ||
          !attr.value
        )
          throw Error('Invalid property');
        const key = attr.name.name;
        const value =
          attr.value.type === 'JSXExpressionContainer'
            ? attr.value.expression
            : attr.value;
        // Models sometimes use HTML syntax for the bounds of a second
        // slider. Normalize literal integers only. The worker checks range.
        if (
          element.name.type === 'JSXIdentifier' &&
          element.name.name === 'slider' &&
          (key === 'min' || key === 'max') &&
          attr.value.type === 'StringLiteral'
        ) {
          if (!/^-?(0|[1-9]\d{0,4})$/.test(attr.value.value))
            throw Error('Expected an integer bound');
          return key + ':' + Number(attr.value.value);
        }
        const code = expr(value, scope);
        // Resolve the current render's handler at dispatch, without subscribing
        // the visible node to the identity of a newly allocated callback.
        if (key === 'onPress' || key === 'onChange') {
          if (!handler(value)) throw Error('Expected handler');
          return (
            key +
            ':' +
            (key === 'onPress'
              ? '()=>(' + code + ')()'
              : 'x=>(' + code + ')(x)')
          );
        }
        return key + ':' + code;
      });
    },
  };
}
