import type { JSXElement, JSXFragment, Node } from '@babel/types';
import { partAttributes } from './parts';
import { attributes, renames } from './primitives';
const decoration = new Set([
  'align',
  'alignmentBaseline',
  'className',
  'dominantBaseline',
  'fillOpacity',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'gap',
  'justify',
  'markerEnd',
  'markerStart',
  'opacity',
  'padding',
  'strokeDasharray',
  'strokeLinecap',
  'strokeLinejoin',
  'strokeOpacity',
  'textAnchor',
]);
// Habits of SVG that say something in a drawing. On these tags they go on to
// the guest, which reads each one as the prop it stands for.
const lines = ['line', 'polyline', 'path', 'arc'];
const drawn = [...lines, 'rect', 'circle', 'ellipse', 'sector', 'polygon'];
const said: Record<string, readonly string[]> = {
  // A separate unit is folded into the metric text before frame validation.
  unit: ['metric'],
  fillOpacity: [...drawn, 'g', 'text'],
  strokeOpacity: [...drawn, 'g', 'text'],
  strokeDasharray: drawn,
  strokeLinecap: lines,
  markerEnd: lines,
  markerStart: lines,
  textAnchor: ['text'],
  fontWeight: ['text'],
  fontFamily: ['text'],
  fontSize: ['text'],
  transform: ['g'],
  viewBox: ['svg'],
  // To say that there is none, as SVG needs to hear.
  fill: ['polyline'],
};
// How a field behaves on the page is the host's to decide as well.
const habits = new Set([
  'autoCapitalize',
  'autoComplete',
  'autoCorrect',
  'autoFocus',
  'enterKeyHint',
  'id',
  'inputMode',
  'name',
  'pattern',
  'placeholder',
  'required',
  'spellCheck',
]);
/** `() => {}` and other functions that give and change nothing. */
export function doesNothing(n: Node): boolean {
  if (
    (n.type !== 'ArrowFunctionExpression' &&
      n.type !== 'FunctionDeclaration') ||
    n.async
  )
    return false;
  const { body } = n;
  return body.type === 'BlockStatement'
    ? body.body.every((x) => x.type === 'ReturnStatement' && !x.argument)
    : /^(Null|Numeric|Boolean|String)Literal$/.test(body.type) ||
        (body.type === 'Identifier' && body.name === 'undefined');
}
/**
 * A handler that a tag can do without. An empty one would make a control that
 * does nothing out of a picture or a card. A box keeps it when it also shows
 * whether it is chosen, which only a button can.
 */
const spare = (tag: string, name: string, shown: boolean) =>
  name === 'onMark' ||
  name === 'onDrag' ||
  // The aircraft of a map, and another name for the step of a player.
  name === 'onMove' ||
  name === 'onStep' ||
  // A chart, and what draws one thing by itself, is as well only read.
  (name === 'onChange' && (tag === 'chart' || Object.hasOwn(partAttributes, tag))) ||
  (name === 'onPress' && tag !== 'button' && !shown);
/** The children of an element or a fragment, with JSX's own white space rules. */
export function jsxChildren(
  nodes: (JSXElement | JSXFragment)['children'],
  read: (x: Node) => string,
  /** The text is kept as it is written, line breaks and all. */
  verbatim = false
) {
  const children: string[] = [];
  for (const x of nodes) {
    if (x.type === 'JSXText' && verbatim) {
      if (x.value.trim()) children.push(JSON.stringify(x.value));
    } else if (x.type === 'JSXText') {
      const lines = x.value.split('\n');
      const text = lines
        .map((line, i) => {
          if (i) line = line.trimStart();
          return i < lines.length - 1 ? line.trimEnd() : line;
        })
        .filter(Boolean)
        .join(' ');
      if (text) children.push(JSON.stringify(text));
    } else if (x.type === 'JSXElement' || x.type === 'JSXFragment')
      children.push(read(x));
    else if (x.type === 'JSXExpressionContainer') {
      if (x.expression.type !== 'JSXEmptyExpression')
        children.push(read(x.expression));
    } else throw Error('Invalid JSX child');
  }
  return children;
}
export function jsxElement(
  node: JSXElement,
  read: (x: Node) => string,
  component: (name: string) => string | undefined,
  field: (name: string) => string,
  isSetter: (node: Node) => boolean
) {
  const opening = node.openingElement;
  if (opening.name.type !== 'JSXIdentifier') throw Error('Expected JSX tag');
  const tag = opening.name.name;
  const helper = component(tag);
  if (!helper && !Object.hasOwn(attributes, tag))
    throw Error('Unknown JSX primitive ' + tag);
  const props: string[] = [];
  let label: string | undefined;
  const seen = new Set<string>();
  const written = (...names: string[]) =>
    opening.attributes.some(
      (attr) =>
        attr.type === 'JSXAttribute' &&
        names.some((name) => name === attr.name.name)
    );
  const shown = written('pressed', 'disabled');
  for (const attr of opening.attributes) {
    if (
      attr.type !== 'JSXAttribute' ||
      attr.name.type !== 'JSXIdentifier'
    )
      throw Error('Expected explicit JSX prop');
    let name = attr.name.name;
    // Lists are matched by position here, so a key has nothing to do.
    if (name === 'key') continue;
    // Its own names only: every record also has a `constructor` and a `toString`.
    const habit = !helper && Object.hasOwn(renames, tag) ? renames[tag] : {};
    const real = Object.hasOwn(habit, name) ? habit[name] : undefined;
    if (real) {
      // The prop itself counts, or the first other name for it.
      if (written(real) || seen.has(real)) continue;
      name = real;
    }
    const known =
      !!helper ||
      attributes[tag].includes(name) ||
      (Object.hasOwn(said, name) && said[name].includes(tag));
    // Looks belong to the host. Leaving one out changes no meaning, so it is
    // not worth the whole answer. Its value is never read. A line and an arc have
    // no fill to leave out.
    if (
      !known &&
      (decoration.has(name) ||
        (tag === 'input' && habits.has(name)) ||
        (['arc', 'line'].includes(tag) && name === 'fill'))
    )
      continue;
    if (seen.has(name) || name === 'children' || !known)
      throw Error(
        'Invalid ' + tag + ' prop ' + name + ' at line ' + attr.loc?.start.line
      );
    const value =
      attr.value?.type === 'JSXExpressionContainer'
        ? attr.value.expression
        : attr.value;
    if (!helper && value && spare(tag, name, shown) && doesNothing(value))
      continue;
    seen.add(name);
    if (!value) {
      props.push((helper ? field(name) : name) + ':true');
      continue;
    }
    let code: string;
    try {
      code = read(value);
    } catch (error) {
      // A look that cannot be read is left out, as all of them once were.
      if (!helper && decoration.has(name)) continue;
      throw error;
    }
    if (name === 'label') label = code;
    const late =
      !helper &&
      // The guest uses function identity to recognize the setter of checked.
      !(tag === 'steps' && name === 'onChange' && isSetter(value)) &&
      [
        'onPress',
        'onChange',
        'onPointer',
        'onKey',
        'onDrag',
        'onEnter',
        'onMark',
        'onMove',
        'onStep',
      ].includes(name) &&
      value.type === 'Identifier';
    props.push(
      (helper ? field(name) : name) +
        ':' +
        (late ? '(...args)=>(' + code + ')(...args)' : code)
    );
  }
  // The lines of a listing and of a derivation are lines of the answer too.
  const children = jsxChildren(
    node.children,
    read,
    !helper && (tag === 'code' || tag === 'formula')
  );
  if (!helper && tag === 'button' && !children.length) {
    if (!label)
      throw Error(
        'Put visible text between button tags at line ' +
          opening.loc?.start.line
      );
    children.push(label);
  }
  if (
    !helper &&
    ['rect', 'circle', 'sector'].includes(tag) &&
    ['onPress', 'onPointer', 'onDrag'].some((name) => seen.has(name)) &&
    !seen.has('label')
  )
    throw Error(
      'Interactive ' + tag + ' needs a label at line ' + opening.loc?.start.line
    );
  if (!helper && tag === 'details' && !seen.has('label'))
    throw Error('details needs a label at line ' + opening.loc?.start.line);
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
