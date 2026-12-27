import * as z from 'zod';
import type { StepsItem } from '../view/steps.js';
import { guestCut } from './habits.js';

/**
 * The most steps in one list, and the most characters in a step or its second
 * line: a paragraph, which wraps. What is longer ends in an ellipsis there,
 * so that words too many never cost the reader the list.
 */
export const stepsMost = 24;
export const stepsLongest = 600;

/** Every prop a model may write on `steps`. The first of each line is its name, the others are habits. */
export const stepsAttributes: readonly string[] = [
  'label', 'title', 'caption',
  'items', 'steps', 'list', 'rows', 'data',
  'mark', 'current', 'active', 'step',
  'checked', 'done', 'completed',
  'onMark',
  'onChange',
];

/**
 * The fields of a `steps` item that no other item has. It also takes `label`,
 * `mark`, `scrub` and `change`, which mean what they mean on a chart. The
 * ticks are in `done`: `checked` is the one boolean of a checkbox.
 */
export const stepsFields = {
  items: z
    .array(z.tuple([z.string().min(1).max(stepsLongest), z.string().max(stepsLongest)]))
    .min(1)
    .max(stepsMost)
    .optional(),
  done: z.array(z.boolean()).min(1).max(stepsMost).optional(),
};

/** What keeps the steps from being drawn, or nothing. */
export function checkSteps(p: Partial<StepsItem>): string | undefined {
  const { items, mark, done } = p;
  if (!items?.length) return 'steps: items needs at least one step';
  if (mark !== undefined && !(Number.isInteger(mark) && mark >= 0 && mark < items.length))
    return `steps: mark ${mark} is not one of the ${items.length} steps`;
  if (done && done.length !== items.length)
    return `steps: checked has ${done.length} entries for ${items.length} steps`;
  if (p.change && !done) return 'steps: onChange needs checked';
  if (p.scrub && mark === undefined) return 'steps: onMark needs mark';
  if (p.scrub && p.change) return 'steps: use onMark or onChange, not both';
  return undefined;
}

/**
 * Runs in the guest, as `shape.steps`. It turns the props into the item and
 * returns what the host calls: with the new position for `onMark`, or with
 * the position and the new tick for `onChange`, which also gets the whole
 * new list. Its children are steps, so the guest must not visit them.
 */
export const stepsGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestCut}
  // The first name is the prop. The others are habits for it.
  const take=(...names)=>{let found;for(const name of names){if(found===undefined)found=rest[name];delete rest[name]}return found};
  const text=(v,what)=>{
    if(typeof v!=="string"&&typeof v!=="number")throw Error("steps: "+what+" must be text");
    return String(read(v)).replace(/\\s+/g," ").trim();
  };
  // A record made by the answer has a dollar sign before each name.
  const field=(from,...names)=>{for(const name of names){const v=from["$"+name]??from[name];if(v!=null&&v!==false)return v}};
  const label=take("label","title","caption");
  let steps=take("items","steps","list","rows","data");
  const mark=take("mark","current","active","step");
  const checked=take("checked","done","completed");
  const {onChange,onMark}=handlers;
  if(onChange!==undefined&&typeof onChange!=="function")throw Error("steps: onChange must be a function");
  if(onMark!==undefined&&typeof onMark!=="function")throw Error("steps: onMark must be a function");
  // Without a list the children are the steps.
  const given=steps!==undefined||children.some(n=>n!==undefined);
  if(steps===undefined){steps=[];const walk=n=>{if(Array.isArray(n))n.forEach(walk);else steps.push(n)};walk(children)}
  if(!Array.isArray(steps))throw Error("steps: items must be a list of steps");
  const items=[];
  for(const entry of steps){
    // {ready && "Step"} is nothing where it is not ready.
    if(entry==null||entry===false||entry===true)continue;
    let line=entry,detail;
    if(Array.isArray(entry))[line,detail]=entry;
    else if(typeof entry==="object"){line=field(entry,"text","title","label","name","step");detail=field(entry,"detail","details","description","note","hint")}
    const at=items.length+1;
    line=line==null||line===false?"":text(line,"step "+at);
    detail=detail==null||detail===false?"":text(detail,"the detail of step "+at);
    if(!line)[line,detail]=[detail,""];
    if(!line)continue;
    items.push([cut(line,${stepsLongest}),cut(detail,${stepsLongest})]);
  }
  const n=items.length;
  // Nothing, or blank words, is no step yet. A record or an undefined one says that a name is not right.
  if(!n&&given&&!steps.some(e=>e===undefined||e!==null&&typeof e==="object"))return null;
  if(!n)throw Error('steps: items needs at least one step, like items={["First", ["Second", "more about it"]]}');
  if(n>${stepsMost})throw Error("steps: items holds at most ${stepsMost} steps, not "+n);
  rest.items=items;
  const name=label==null||label===false?"":text(label,"label");
  if(name)rest.label=cut(name,120);
  // The nearest step. A place outside the list is none.
  const at=mark==null||mark===false||mark===""?NaN:Math.round(Number(typeof mark==="string"?read(mark):mark));
  if(at>=0&&at<n)rest.mark=at;
  let done;
  if(checked!==undefined&&checked!==null){
    const ticks=Array.isArray(checked)?checked:undefined;
    if(ticks&&ticks.every(v=>typeof v==="boolean"))done=items.map((_,i)=>ticks[i]===true);
    // Ones and zeros, one for each step, or else the positions of the steps that are done.
    else if(ticks&&ticks.every(v=>Number.isInteger(v)&&v>=0))done=ticks.length===n&&ticks.every(v=>v<2)?ticks.map(v=>v===1):items.map((_,i)=>ticks.includes(i));
    else throw Error("steps: checked must be a list of true and false, one for each step");
  }
  if(onChange){
    // A list to tick starts with nothing ticked.
    done??=items.map(()=>false);
    rest.done=done;
    rest.change=true;
    // The handler also gets the whole new list, so it cannot get it wrong.
    return (i,on)=>onChange(i,!!on,done.map((was,k)=>k===i?!!on:was));
  }
  if(done)rest.done=done;
  if(onMark){
    // One of the two moves a list. The reader starts at the first step.
    rest.mark=Math.min(n-1,Math.max(0,at||0));
    rest.scrub=true;
    return i=>onMark(i);
  }
}`)();
