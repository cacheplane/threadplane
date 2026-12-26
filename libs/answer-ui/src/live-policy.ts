import type { Node, Statement, JSXOpeningElement } from '@babel/types';
import { jsLiteral } from './js-literal';

// Opt-in compiler policy for live responses. Emit code from recognized AST
// nodes only. Source ranges and user-chosen identifiers never become code.
export function livePolicy(incremental: boolean, selective: boolean) {
  const names = new Map<string, string>();
  const setters = new Map<string, string>();
  // Component factories and their deferred calculations share the scope
  // object. The sealed preamble refers to its own lexical variables.
  let prefix = '';
  function bind(name: string) {
    if (
      names.has(name) ||
      setters.has(name) ||
      name === 'Math' ||
      name === 'useState'
    )
      throw Error('Repeated or reserved name');
    const local = 'v' + names.size;
    names.set(name, local);
    return local;
  }
  function expr(n: Node | null | undefined, depth = 0): string {
    if (!n || depth > 24) throw Error('Invalid expression');
    const child = (node: Node | null) => expr(node, depth + 1);
    switch (n.type) {
      case 'NumericLiteral':
      case 'StringLiteral':
      case 'BooleanLiteral':
        return jsLiteral(n.value);
      case 'Identifier': {
        const local = names.get(n.name);
        if (local) return selective ? `s.${local}()` : prefix + local;
        break;
      }
      case 'ArrayExpression':
        return '[' + n.elements.map(child).join(',') + ']';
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
        if (['+', '-', '!'].includes(n.operator))
          return `(${n.operator} ${child(n.argument)})`;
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
            '<',
            '<=',
            '>',
            '>=',
            '===',
            '!==',
            '&&',
            '||',
          ].includes(n.operator)
        )
          return `(${child(n.left)} ${n.operator} ${child(n.right)})`;
        break;
      case 'ConditionalExpression':
        return `(${child(n.test)} ? ${child(n.consequent)} : ${child(
          n.alternate
        )})`;
      case 'CallExpression': {
        const m = n.callee;
        if (
          m.type !== 'MemberExpression' ||
          m.computed ||
          m.property.type !== 'Identifier'
        )
          break;
        const method = m.property.name;
        if (
          m.object.type === 'Identifier' &&
          m.object.name === 'Math' &&
          [
            'round',
            'floor',
            'ceil',
            'min',
            'max',
            'abs',
            'pow',
            'sqrt',
          ].includes(method)
        )
          return `Math.${method}(${n.arguments.map(child).join(',')})`;
        if (
          method === 'toFixed' &&
          n.arguments.length === 1 &&
          n.arguments[0].type === 'NumericLiteral' &&
          Number.isInteger(n.arguments[0].value) &&
          n.arguments[0].value <= 6
        )
          return `(${child(m.object)}).toFixed(${n.arguments[0].value})`;
        break;
      }
    }
    throw Error('Unsupported calculation');
  }
  return {
    logic(body: Statement[], deferred = false) {
      if (deferred && !body.length) throw Error('Empty calculation block');
      prefix = deferred && incremental ? 's.' : '';
      return body
        .map((statement) => {
          if (
            statement.type !== 'VariableDeclaration' ||
            statement.kind !== 'const' ||
            statement.declarations.length !== 1
          )
            throw Error('Expected one const');
          const { id, init } = statement.declarations[0];
          if (id.type === 'Identifier') {
            const value = expr(init);
            const target = bind(id.name);
            if (selective) return `s.derive("${target}", () => (${value}));`;
            return `${prefix || 'const '}${target} = ${value};`;
          }
          if (deferred) throw Error('State slots are sealed');
          if (
            id.type !== 'ArrayPattern' ||
            id.elements.length !== 2 ||
            init?.type !== 'CallExpression' ||
            init.callee.type !== 'Identifier' ||
            init.callee.name !== 'useState' ||
            init.arguments.length !== 1
          )
            throw Error('Invalid state');
          const [name, setter] = id.elements;
          if (
            name?.type !== 'Identifier' ||
            setter?.type !== 'Identifier' ||
            setters.size >= 4
          )
            throw Error('Invalid binding');
          const seed = expr(init.arguments[0]);
          const local = bind(name.name);
          if (names.has(setter.name) || setters.has(setter.name))
            throw Error('Duplicate setter');
          setters.set(setter.name, name.name);
          if (selective) return `s.useState("${local}", ${seed});`;
          return `const [${local}, set_${local}] = useState(${seed});`;
        })
        .join('\n');
    },
    bindings() {
      return [
        ...names.values(),
        ...Array.from(setters.values(), (name) => 'set_' + names.get(name)),
      ].join(',');
    },
    props(element: JSXOpeningElement) {
      if (incremental) prefix = 's.';
      let value, setter;
      const props = element.attributes.map((attr) => {
        if (
          attr.type !== 'JSXAttribute' ||
          attr.name.type !== 'JSXIdentifier' ||
          !attr.value
        )
          throw Error('Invalid attribute');
        const name = attr.name.name;
        const input =
          attr.value.type === 'JSXExpressionContainer'
            ? attr.value.expression
            : attr.value;
        if (name === 'onChange') {
          if (input.type !== 'Identifier') throw Error('Expected setter');
          setter = setters.get(input.name);
          if (!setter) throw Error('Unknown setter');
          return 'onChange:' + prefix + 'set_' + names.get(setter);
        }
        if (name === 'value' && input.type === 'Identifier') value = input.name;
        return name + ':' + expr(input);
      });
      if (setter && setter !== value) throw Error('Mismatched setter');
      return props;
    },
  };
}
