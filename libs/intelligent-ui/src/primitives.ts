import * as z from 'zod';
import { jsLiteral } from './js-literal';
// The input encodings live with the renderer that sends them.
import {
  bound,
  phases,
  pointerBase,
  side,
  slots,
  viewKeys,
  viewPosition,
} from './view/codes';
export {
  viewChange,
  viewPosition,
  viewKeys,
  viewKey,
  viewPointer,
  isPointerMove,
} from './view/codes';

// Shared vocabulary for the compiler and the frame validator. The host
// receives a bounded preorder list, never executable code or markup.
export const attributes: Record<string, readonly string[]> = {
  row: [],
  stack: [],
  box: [],
  grid: ['columns'],
  input: [
    'type',
    'label',
    'min',
    'max',
    'step',
    'value',
    'checked',
    'disabled',
    'onChange',
  ],
  text: ['tone', 'size', 'x', 'y', 'fill'],
  button: ['onPress', 'disabled', 'label', 'pressed'],
  polyline: ['points', 'stroke', 'strokeWidth'],
  polygon: ['points', 'fill', 'stroke', 'strokeWidth'],
  svg: ['width', 'height', 'label', 'onPointer', 'onKey'],
  rect: [
    'x',
    'y',
    'width',
    'height',
    'rx',
    'fill',
    'onPress',
    'label',
    'onPointer',
    'onKey',
  ],
  circle: ['cx', 'cy', 'r', 'fill', 'onPress', 'label', 'onPointer', 'onKey'],
  line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'strokeWidth'],
};
const paint = z.enum(['ink', 'muted', 'signal', 'tint', 'paper']);
const coord = z.number().min(-4096).max(4096);
const length = z.number().min(0).max(4096);
const integer = z.int().min(-bound).max(bound);

const item = z.strictObject({
  tag: z.enum([
    'grid',
    'input',
    'polygon',
    'polyline',
    'stack',
    'row',
    'box',
    'button',
    'text',
    'svg',
    'rect',
    'circle',
    'line',
  ]),
  depth: z.int().min(0).max(8),
  text: z.string().max(1024).optional(),
  label: z.string().trim().min(1).max(120).optional(),
  press: z.literal(true).optional(),
  pointer: z.literal(true).optional(),
  keyboard: z.literal(true).optional(),
  pressed: z.boolean().optional(),
  change: z.literal(true).optional(),
  columns: z.int().min(1).max(8).optional(),
  points: z
    .array(z.tuple([coord, coord]))
    .min(2)
    .max(128)
    .optional(),
  type: z.enum(['range', 'checkbox']).optional(),
  min: integer.optional(),
  max: integer.optional(),
  value: integer.optional(),
  step: z
    .int()
    .min(1)
    .max(2 * bound)
    .optional(),
  checked: z.boolean().optional(),
  disabled: z.boolean().optional(),
  size: z.enum(['small', 'large']).optional(),
  tone: paint.optional(),
  fill: paint.optional(),
  stroke: paint.optional(),
  x: coord.optional(),
  y: coord.optional(),
  cx: coord.optional(),
  cy: coord.optional(),
  x1: coord.optional(),
  x2: coord.optional(),
  y1: coord.optional(),
  y2: coord.optional(),
  width: length.optional(),
  height: length.optional(),
  rx: length.optional(),
  r: length.optional(),
  strokeWidth: length.max(16).optional(),
});
type Item = z.infer<typeof item>;
function inRange(p: Item, value: number) {
  return (
    p.min !== undefined &&
    p.max !== undefined &&
    p.min < p.max &&
    value >= p.min &&
    value <= p.max &&
    (value - p.min) % (p.step ?? 1) === 0
  );
}
export function acceptsViewInput(items: Item[], code: number) {
  const index = viewPosition(code);
  const p = items[index];
  if (!p || p.disabled) return false;
  if (code > 0) {
    const payload = Math.floor((code - 1) / slots);
    if (!payload) return !!p.press;
    if (payload < pointerBase) return !!p.keyboard;
    if (!p.pointer) return false;
    const point = Math.floor((payload - pointerBase) / phases.length);
    let parent = index;
    while (parent > 0 && items[parent].tag !== 'svg') parent--;
    const svg = items[parent];
    return (
      svg.tag === 'svg' &&
      point % side <= (svg.width ?? 0) &&
      Math.floor(point / side) <= (svg.height ?? 0)
    );
  }
  const value = Math.floor((-code - 1) / slots) - bound;
  return (
    !!p.change &&
    (p.type === 'checkbox' ? value === 0 || value === 1 : inRange(p, value))
  );
}
const shapes = ['rect', 'circle', 'line', 'polyline', 'polygon'];
const eventProps: Record<string, string> = {
  press: 'onPress',
  change: 'onChange',
  pointer: 'onPointer',
  keyboard: 'onKey',
};
export const view = z.strictObject({
  type: z.literal('view'),
  items: z
    .array(item)
    .min(1)
    .max(slots)
    .refine((items) => {
      const parents: string[] = [];
      for (const [i, p] of items.entries()) {
        const { depth, tag } = p;
        if (depth > parents.length || (i > 0 && depth === 0)) return false;
        parents.length = depth;
        const parent = parents.at(-1);
        if (parent && !['stack', 'row', 'box', 'grid', 'svg'].includes(parent))
          return false;
        if (
          parent === 'svg'
            ? !shapes.includes(tag) && tag !== 'text'
            : shapes.includes(tag)
        )
          return false;
        parents.push(tag);
        for (const key of Object.keys(p)) {
          if (key === 'tag' || key === 'depth' || key === 'text') continue;
          if (!attributes[tag].includes(eventProps[key] ?? key)) return false;
        }
        if (tag === 'grid' && !p.columns) return false;
        if (tag === 'input') {
          if (!p.type || !p.change || !p.label) return false;
          if (p.type === 'range') {
            if (
              p.checked !== undefined ||
              p.value === undefined ||
              !inRange(p, p.value)
            )
              return false;
          } else if (
            p.checked === undefined ||
            [p.value, p.min, p.max, p.step].some((v) => v !== undefined)
          )
            return false;
        }
        if (tag === 'polyline' && (!p.points || !p.stroke)) return false;
        if (tag === 'polygon' && (!p.points || p.points.length < 3 || !p.fill))
          return false;
        if ((tag === 'text' || tag === 'button') !== (p.text !== undefined))
          return false;
        if (tag === 'button' && (!p.press || !p.text?.trim())) return false;
        if (
          tag === 'text' &&
          parent === 'svg' &&
          (p.x === undefined || p.y === undefined)
        )
          return false;
        if (tag === 'svg' && (!p.width || !p.height || !p.label)) return false;
        if (
          tag === 'rect' &&
          (p.x === undefined ||
            p.y === undefined ||
            p.width === undefined ||
            p.height === undefined)
        )
          return false;
        if (
          tag === 'circle' &&
          (p.cx === undefined || p.cy === undefined || p.r === undefined)
        )
          return false;
        if (tag === 'line' && [p.x1, p.x2, p.y1, p.y2].includes(undefined))
          return false;
        if (p.press && tag !== 'button' && !p.label) return false;
        if ((p.pointer || p.keyboard) && (!p.label || p.press)) return false;
      }
      return true;
    }, 'Invalid JSX layout'),
});

// The numbered press callbacks stay in the same QuickJS context as state.
export const jsxRuntime = `
 s.view=root=>{
   const items=[],actions=[],pointers=[],keys=[];
   let visits=0;
   function visit(node,depth,level){
     if(++visits>512||level>32||depth>8)throw Error("View too large");
     if(Array.isArray(node)){for(const child of node)visit(child,depth,level+1);return}
     if(node===false||node==null)return;
     if(!node||typeof node!=="object"||items.length>=${slots})throw Error("Expected primitive");
     const {tag,props,children}=node;
     const {onPress,onChange,onPointer,onKey,...rest}=props;
     const item={tag,depth,...rest};
     items.push(item);
     if(onPointer!==undefined){
       if(typeof onPointer!=="function")throw Error("Expected pointer callback");
       pointers[items.length-1]=onPointer;item.pointer=true;
     }
     if(onKey!==undefined){
       if(typeof onKey!=="function")throw Error("Expected key callback");
       keys[items.length-1]=onKey;item.keyboard=true;
     }
     if(tag==="input"){
       if(typeof onChange!=="function")throw Error("Expected input callback");
       actions[items.length]=onChange;item.change=true;
     }
     if(onPress!==undefined){
       if(typeof onPress!=="function")throw Error("Expected press callback");
       actions[items.length]=onPress;item.press=true;
     }
     if(tag==="text"||tag==="button"){
       if(!children.every(x=>typeof x==="string"||typeof x==="number"))throw Error("Expected text");
       item.text=children.join("");
     }else for(const child of children)visit(child,depth+1,level+1);
   }
   visit(root,0,0);
   return {type:"view",items,activate:code=>{
     if(code>0){
       const payload=Math.floor((code-1)/${slots});
       if(!payload)return actions[code]();
       const i=(code-1)%${slots};
       if(payload<${pointerBase})return keys[i](${jsLiteral(
  viewKeys
)}[payload-1]);
       const offset=payload-${pointerBase};
       const point=Math.floor(offset/${phases.length});
       return pointers[i](point%${side},Math.floor(point/${side}),${jsLiteral(
  phases
)}[offset%${phases.length}]);
     }
     const index=(-code-1)%${slots};
     const value=Math.floor((-code-1)/${slots})-${bound};
     actions[index+1](items[index].type==="checkbox"?!!value:value);
   }};
 };
`;
