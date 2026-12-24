import type { JSXElement, Node } from '@babel/types';
import { attributes } from './primitives';
export function jsxElement(
  node: JSXElement,
  read: (x: Node) => string,
  component: (name: string) => string | undefined,
  field: (name: string) => string
) {
  const opening = node.openingElement;
  if (opening.name.type !== 'JSXIdentifier') throw Error('Expected JSX tag');
  const tag = opening.name.name;
  const helper = component(tag);
  if (!helper && !Object.hasOwn(attributes, tag))
    throw Error('Unknown JSX primitive ' + tag);
  const props: string[] = [];
  const seen = new Set<string>();
  for (const attr of opening.attributes) {
    if (
      attr.type !== 'JSXAttribute' ||
      attr.name.type !== 'JSXIdentifier' ||
      !attr.value
    )
      throw Error('Expected explicit JSX prop');
    const name = attr.name.name;
    if (
      seen.has(name) ||
      name === 'children' ||
      (!helper && !attributes[tag].includes(name))
    )
      throw Error(
        'Invalid ' + tag + ' prop ' + name + ' at line ' + attr.loc?.start.line
      );
    seen.add(name);
    const value =
      attr.value.type === 'JSXExpressionContainer'
        ? attr.value.expression
        : attr.value;
    const code = read(value);
    const late =
      !helper &&
      ['onPress', 'onChange', 'onPointer', 'onKey'].includes(name) &&
      value.type === 'Identifier';
    props.push(
      (helper ? field(name) : name) +
        ':' +
        (late ? '(...args)=>(' + code + ')(...args)' : code)
    );
  }
  const children: string[] = [];
  for (const x of node.children) {
    if (x.type === 'JSXText') {
      const text = x.value.replace(/\s*\n\s*/g, ' ').trim();
      if (text || (!x.value.includes('\n') && x.value.length))
        children.push(JSON.stringify(x.value.includes('\n') ? text : x.value));
    } else if (x.type === 'JSXElement') children.push(read(x));
    else if (
      x.type === 'JSXExpressionContainer' &&
      x.expression.type !== 'JSXEmptyExpression'
    )
      children.push(read(x.expression));
    else throw Error('Invalid JSX child');
  }
  if (!helper && tag === 'button' && !children.length)
    throw Error(
      'Put visible text between button tags at line ' + opening.loc?.start.line
    );
  if (
    !helper &&
    (tag === 'rect' || tag === 'circle') &&
    (seen.has('onPress') || seen.has('onPointer')) &&
    !seen.has('label')
  )
    throw Error(
      'Interactive ' + tag + ' needs a label at line ' + opening.loc?.start.line
    );
  const content = '[' + children.join(',') + ']';
  if (helper) {
    props.push(field('children') + ':' + content);
    return helper + '({' + props.join(',') + '})';
  }
  return (
    '({tag:' +
    JSON.stringify(tag) +
    ',props:{' +
    props.join(',') +
    '},children:' +
    content +
    '})'
  );
}
