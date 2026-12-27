// Runs the guest text of a part the way the JSX runtime does, for the specs
// in this folder. The four helpers are the ones `jsxRuntime` gives a shape.
type Handlers = Partial<Record<'onChange' | 'onMark' | 'onPress' | 'onDrag', unknown>>;
type Shape = (rest: Record<string, unknown>, children: unknown[], handlers: Handlers) => unknown;

const helpers = `
  const read=v=>v;
  const word=v=>{
    if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");
    return String(v);
  };
  const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
  const color=v=>{
    if(typeof v!=="string"||!/^#[0-9a-f]+$/i.test(read(v)))return v;
    const hex=v.toLowerCase();
    return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
  };`;

/** The props a model wrote go in. The fields of the item and the handler come out. */
export function guest(source: string) {
  const shape = new Function(`"use strict";${helpers}return (${source})`)() as Shape;
  return (props: Record<string, unknown>, handlers: Handlers = {}) => {
    const rest = { ...props };
    const handler = shape(rest, [], handlers) as ((at: number, value?: number) => unknown) | undefined;
    return { rest, handler };
  };
}
/** A record as the compiler writes it for the guest: every field with a dollar sign. */
export const record = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => ['$' + key, value]));
