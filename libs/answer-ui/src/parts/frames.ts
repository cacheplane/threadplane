import * as z from 'zod';
import type { ViewItem } from '../api.js';

export const framesAttributes = ['label', 'calls', 'mark', 'onMark'];

const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{Cc}\p{Cs}]+$/u);
const value = z.union([z.string().max(256), z.number(), z.boolean(), z.null()]);
const locals = z
  .array(z.tuple([name, value]))
  .max(12)
  .refine((pairs) => new Set(pairs.map(([key]) => key)).size === pairs.length);
export const framesFields = {
  calls: z
    .array(z.tuple([name, z.int().min(1).max(1_000_000), locals]))
    .max(16),
};

export function checkFrames({ calls = [], mark, scrub }: ViewItem) {
  if (!calls.length)
    return mark === undefined && !scrub
      ? undefined
      : 'frames: no call to inspect';
  return typeof mark === 'number' && mark < calls.length
    ? undefined
    : 'frames: mark must name a call';
}

// A finished trace can have an empty stack. Keep the empty state visible,
// but issue no control for it. The host checks every nested tuple and value.
export const framesGuest = `(rest,children,{onMark})=>{
  if(!Array.isArray(rest.calls))throw Error("frames: give calls as [name,line,locals] entries");
  const n=rest.calls.length;
  if(!n){delete rest.mark;return}
  if(rest.mark==null)rest.mark=n-1;
  if(onMark===undefined)return;
  if(typeof onMark!=="function")throw Error("frames: onMark must be a function");
  rest.scrub=true;
  return i=>onMark(i);
}`;
