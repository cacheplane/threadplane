import type { Node, Statement, JSXOpeningElement } from '@babel/types';
import { jsxElement } from './jsx-element';
import { mathConstants, mathMethods } from './js-math';
import { jsLiteral } from './js-literal';

// A separate, opt-in language. Emit only known AST forms and compiler-owned
// identifiers. No arbitrary property access, global lookups or host callbacks.
export function hookPolicy(lowerLocals = true, jsx = false, expanded = false) {
  const helpers = new Map<string, string>();
  let defining = false;
  const names = new Map<string, string>();
  const fields = new Map<string, string>();
  let sequence = 0;
  const early = new Map<Node, { index: number; seed: string }>();
  const field = (key: string) => {
    const id = fields.get(key) ?? 'k' + fields.size;
    fields.set(key, id);
    return id;
  };
  type Env = Map<string, string>;
  // Capture free lexical bindings while emitting a pure initializer. Names
  // introduced by callbacks have fresh compiler IDs, even when shadowed.
  type Capture = { outer: Env; inputs: string[]; safe: boolean };
  let capture: Capture | undefined;
  const renderScopes = new WeakSet<Env>();
  const hookArrows = new WeakSet<Node>();
  const callbacks = new WeakSet<Node>();
  // Cache scalar results. A newly allocated list/object used as an effect
  // dependency must keep normal JS identity even when its contents match.
  function shareable(n: Node, depth = 0): boolean {
    if (depth > 40) return false;
    switch (n.type) {
      case 'ConditionalExpression':
        return (
          shareable(n.consequent, depth + 1) &&
          shareable(n.alternate, depth + 1)
        );
      case 'LogicalExpression':
        return shareable(n.left, depth + 1) && shareable(n.right, depth + 1);
      case 'CallExpression': {
        const c = n.callee;
        if (c.type === 'Identifier') return c.name === 'String';
        if (c.type !== 'MemberExpression' || c.property.type !== 'Identifier')
          return false;
        if (c.object.type === 'Identifier' && c.object.name === 'Math')
          return true;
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
            shareable(seed, depth + 1)
          );
        }
        return ['join', 'padStart', 'toFixed'].includes(c.property.name);
      }
      case 'MemberExpression':
        return !n.computed;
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
      !shareable(init)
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
    if (
      n?.type !== 'Identifier' ||
      ['clock', 'Math', 'useState', 'useEffect', 'String'].includes(n.name)
    )
      throw Error('Expected local identifier');
    const id = 'v' + sequence++;
    env.set(n.name, id);
    return id;
  }
  function expr(n: Node | null | undefined, env: Env, depth = 0): string {
    if (!n || depth > 40) throw Error('Invalid hook expression');
    const child = (x: Node | null | undefined) => expr(x, env, depth + 1);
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
          field
        );
      case 'StringLiteral':
      case 'NumericLiteral':
      case 'BooleanLiteral':
        return jsLiteral(n.value);
      case 'Identifier': {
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
              if (
                p.type !== 'ObjectProperty' ||
                p.computed ||
                p.key.type !== 'Identifier'
              )
                throw Error('Expected named fields');
              return field(p.key.name) + ':' + child(p.value);
            })
            .join(',') +
          '})'
        );
      case 'TemplateLiteral':
        return (
          '(' +
          n.quasis
            .map(
              (q, i) =>
                jsLiteral(q.value.cooked) +
                (i < n.expressions.length
                  ? ' + ' + child(n.expressions[i])
                  : '')
            )
            .join(' + ') +
          ')'
        );
      case 'UnaryExpression':
        if (['!', '-', '+'].includes(n.operator))
          return '(' + n.operator + ' ' + child(n.argument) + ')';
        break;
      case 'BinaryExpression':
      case 'LogicalExpression':
        if (
          [
            '+',
            '-',
            '*',
            '/',
            '%',
            '**',
            '===',
            '!==',
            '<',
            '>',
            '<=',
            '>=',
            '||',
            '&&',
            '??',
          ].includes(n.operator)
        )
          return (
            '(' + child(n.left) + ' ' + n.operator + ' ' + child(n.right) + ')'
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
        const scope = new Map(env);
        if (hookArrows.has(n)) renderScopes.add(scope);
        const params = n.params.map((p) => {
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
          (n.body.type === 'BlockStatement'
            ? block(n.body.body, scope, depth + 1)
            : expr(n.body, scope, depth + 1)) +
          ')'
        );
      }
      case 'MemberExpression':
        if (
          expanded &&
          !n.computed &&
          n.object.type === 'Identifier' &&
          n.object.name === 'Math' &&
          n.property.type === 'Identifier' &&
          mathConstants.includes(n.property.name)
        )
          return 'Math.' + n.property.name;
        if (n.computed)
          return '(' + child(n.object) + ')[+' + '(' + child(n.property) + ')]';
        if (n.property.type === 'Identifier' && n.property.name === 'length')
          return '(' + child(n.object) + ').length';
        break;
      case 'CallExpression': {
        const c = n.callee;
        const args = () => n.arguments.map(child).join(',');
        if (c.type === 'Identifier') {
          if (c.name === 'String') return 'String(' + args() + ')';
          if (capture) capture.safe = false;
          return child(c) + '(' + args() + ')';
        }
        if (
          c.type !== 'MemberExpression' ||
          c.computed ||
          c.property.type !== 'Identifier'
        )
          break;
        const m = c.property.name;
        if (
          expanded &&
          (m === 'toLocaleString' || m === 'toString') &&
          (n.arguments.length === 0 ||
            (m === 'toString' && n.arguments.length === 1))
        ) {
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
        if (expanded && !env.has('Array')) {
          // Only fresh, bounded sequences. Never expose Array itself or
          // allow .fill on an existing array (including a state value).
          const base = c.object;
          const length = (size: Node | undefined) =>
            '((n)=>{if(!Number.isInteger(n)||n<0||n>512)throw Error("Invalid sequence length");return n})(' +
            child(size) +
            ')';
          if (
            m === 'fill' &&
            base.type === 'CallExpression' &&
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
            n.arguments.length === 2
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
              mapper.type === 'ArrowFunctionExpression'
            ) {
              return (
                'Array.from({length:' +
                length(prop.value) +
                '},' +
                child(mapper) +
                ')'
              );
            }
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
          c.object.type === 'Identifier' &&
          c.object.name === 'Math' &&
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
          return 'Math.' + m + '(' + args() + ')';
        if (
          c.object.type === 'Identifier' &&
          c.object.name === 'clock' &&
          m === 'every'
        ) {
          const [ms, callback] = n.arguments;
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
        throw Error(
          'Unsupported method .' + m + ' at line ' + n.loc?.start.line
        );
      }
    }
    throw Error(
      'Unsupported hook expression ' + n.type + ' at line ' + n.loc?.start.line
    );
  }
  function block(body: Statement[], env: Env, d: number): string {
    if (d > 40) throw Error('Block too deep');
    return '{' + body.map((n) => statement(n, env, d + 1)).join('\n') + '}';
  }
  function statement(n: Statement, env: Env, d: number): string {
    if (d > 40) throw Error('Block too deep');
    const read = (x: Node) => expr(x, env, d + 1);
    switch (n.type) {
      case 'BlockStatement':
        return block(n.body, new Map(env), d + 1);
      case 'IfStatement':
        return (
          'if(' +
          read(n.test) +
          '){' +
          statement(n.consequent, new Map(env), d + 1) +
          '}' +
          (n.alternate
            ? 'else{' + statement(n.alternate, new Map(env), d + 1) + '}'
            : '')
        );
      case 'ReturnStatement':
        return n.argument ? 'return ' + read(n.argument) + ';' : 'return;';
      case 'FunctionDeclaration': {
        if (n.generator || n.async) break;
        const id = bind(env, n.id),
          scope = new Map(env);
        if (renderScopes.has(env) && n.id && /^use[A-Z]/.test(n.id.name))
          renderScopes.add(scope);
        const params = n.params.map((p) => {
          if (jsx && p.type === 'ObjectPattern')
            return (
              '{' +
              p.properties
                .map((prop) => {
                  if (
                    prop.type !== 'ObjectProperty' ||
                    prop.computed ||
                    prop.key.type !== 'Identifier'
                  )
                    throw Error('Expected named component props');
                  return field(prop.key.name) + ':' + bind(scope, prop.value);
                })
                .join(',') +
              '}'
            );
          return bind(scope, p);
        });
        return (
          'function ' +
          id +
          '(' +
          params.join(',') +
          ')' +
          block(n.body.body, scope, d + 1)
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
          const seed = read(init.arguments[0]);
          return (
            'const [' +
            id.elements.map((x) => bind(env, x)).join(',') +
            ']=useState(' +
            seed +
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
        const value =
          (id.type === 'Identifier' ? local(init, env, d + 1) : undefined) ??
          read(init);
        if (id.type === 'Identifier')
          return 'const ' + bind(env, id) + '=' + value + ';';
        if (id.type === 'ObjectPattern')
          return (
            'const {' +
            id.properties
              .map((p) => {
                if (
                  p.type !== 'ObjectProperty' ||
                  p.computed ||
                  p.key.type !== 'Identifier'
                )
                  throw Error('Invalid hook binding');
                return field(p.key.name) + ':' + bind(env, p.value);
              })
              .join(',') +
            '}=' +
            value +
            ';'
          );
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
        return read(x) + ';';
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
