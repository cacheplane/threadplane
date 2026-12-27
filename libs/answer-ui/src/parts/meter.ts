import * as z from 'zod';
import type { MeterItem } from '../view/meter.js';
import { guestCut } from './habits.js';

// The language side of `meter`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one.

/** Every prop a model may write, with the other names people use for them. */
export const meterAttributes: readonly string[] = [
  'label',
  'kind',
  'value',
  'min',
  'max',
  'unit',
  'display',
  'zones',
  'marks',
  'parts',
  // Habits.
  'title',
  'name',
  'type',
  'variant',
  'shape',
  'current',
  'now',
  'capacity',
  'total',
  'limit',
  'units',
  'suffix',
  'valueText',
  'text',
  'bands',
  'ranges',
  'thresholds',
  'arcs',
  'mark',
  'ticks',
  'markers',
  'limits',
  'lines',
  'segments',
  'items',
  'stack',
  'breakdown',
  'data',
];

const paint = z.union([
  z.enum(['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);
const amount = z.number().min(-1e100).max(1e100);
const name = z.string().trim().min(1).max(120);

/** The fields of a meter item. Spread them into a strict object beside `tag` and `depth`. */
export const meterFields = {
  label: name,
  kind: z.enum(['bar', 'dial', 'stack']),
  min: amount,
  max: amount.optional(),
  value: amount.optional(),
  unit: z.string().trim().min(1).max(64).optional(),
  display: z.string().min(1).max(60).optional(),
  zones: z.array(z.tuple([amount, amount, paint])).min(1).max(8).optional(),
  marks: z
    .array(z.union([z.tuple([amount, z.string().max(80)]), z.tuple([amount, z.string().max(80), paint])]))
    .min(1)
    .max(8)
    .optional(),
  parts: z
    .array(z.union([z.tuple([name, amount.min(0)]), z.tuple([name, amount.min(0), paint])]))
    .min(1)
    .max(10)
    .optional(),
};

/** What stops a meter from being drawn, or nothing. Its fields have passed `meterFields`. */
export function checkMeter(p: MeterItem): string | undefined {
  const { min, max, value, zones = [], marks = [], parts } = p;
  if (p.kind === 'stack') {
    if (!parts) return 'meter: parts are missing';
    if (value !== undefined || p.zones || p.marks) return 'meter: parts take no value, zones or marks';
    if (min !== 0 || (max !== undefined && max < 0)) return 'meter: parts are measured from 0 to max';
    return undefined;
  }
  if (parts) return 'meter: parts need kind "stack"';
  if (value === undefined) return 'meter: value is missing';
  if (max === undefined || !(min < max)) return 'meter: max must be above min';
  let end = min;
  for (const [from, to] of zones) {
    if (from < end || !(from < to) || to > max) return 'meter: zones must follow each other from min to max';
    end = to;
  }
  if (marks.some(([at]) => at < min || at > max)) return 'meter: marks must lie from min to max';
  return undefined;
}

/**
 * Guest source: `(rest, children, handlers) => undefined`. It turns the props
 * a model wrote into the fields above. A meter has no handlers. It uses the
 * guest's `word`, `list`, `color` and `read`.
 */
export const meterGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestCut}
  // The first name is ours. The others are what people also call it.
  const take=(...names)=>{
    let found;
    for(const n of names){if(found===undefined&&rest[n]!==undefined)found=rest[n];delete rest[n]}
    return found;
  };
  const numeric=v=>typeof v==="number"||typeof v==="string"&&read(v).trim()!==""&&Number.isFinite(Number(v));
  const num=(v,what)=>{
    const n=typeof v==="string"&&read(v).trim()!==""?Number(v):v;
    if(typeof n!=="number"||!Number.isFinite(n))throw Error("meter: "+what+" must be a number");
    return n;
  };
  const tones=new Map(Object.entries({success:"good",ok:"good",positive:"good",green:"good",warning:"warn",caution:"warn",amber:"warn",yellow:"warn",orange:"warn",danger:"bad",error:"bad",negative:"bad",red:"bad",critical:"bad",note:"info",blue:"info",neutral:"info",white:"paper",black:"ink",gray:"muted",grey:"muted",accent:"signal",primary:"signal"}));
  // A paint by any of its names, or nothing for a word that is none.
  const paint=v=>{
    if(typeof v!=="string")return;
    const name=read(v).trim().toLowerCase();
    const p=color(tones.get(name)??name);
    return ["ink","muted","signal","tint","paper","good","warn","bad","info"].includes(p)||/^#[0-9a-f]{6}$/.test(p)?p:undefined;
  };
  // An entry as a tuple, or as a record whose fields carry a dollar sign.
  const entry=(e,...fields)=>{
    if(Array.isArray(e))return e;
    if(e===null||typeof e!=="object")return [e];
    return fields.map(names=>{for(const n of names){if(e["$"+n]!==undefined)return e["$"+n]}});
  };
  let label=take("label","title","name");
  const kind=take("kind","type","variant","shape");
  const value=take("value","current","now");
  const max=take("max","capacity","total","limit");
  const min=rest.min;
  const unit=take("unit","units","suffix");
  const display=take("display","valueText","text");
  let zones=take("zones","bands","ranges","thresholds","arcs");
  let marks=take("marks","mark","ticks","markers","limits","lines");
  const parts=take("parts","segments","items","stack","breakdown","data");
  delete rest.min;
  // Without a name it says what it is.
  if(label==null||label===false||!word(label).trim())label=parts!==undefined?"Total":"Value";
  rest.label=cut(word(label).trim(),120);
  if(unit!=null&&word(unit).trim())rest.unit=cut(word(unit).trim(),64);
  if(display!=null&&word(display))rest.display=cut(word(display),60);
  if(parts!==undefined){
    rest.kind="stack";
    rest.parts=list(parts,"parts").map(e=>{
      let [a,b,c]=entry(e,["name","label","text"],["amount","value"],["paint","color","tone","fill"]);
      if(numeric(a)&&!numeric(b)&&b!=null)[a,b]=[b,a];
      if(a==null||!word(a).trim())throw Error("meter: parts are [name, amount]");
      const amount=num(b,"the amount of a part");
      // What is left can go below nothing under a control. The bar has no place for it then.
      if(amount<0&&handlers?.begun)return;
      if(amount<0)throw Error("meter: the amount of a part cannot be negative");
      const p=paint(c);
      return p?[word(a).trim(),amount,p]:[word(a).trim(),amount];
    }).filter(Boolean);
    if(!rest.parts.length)return null;
    cuts(rest.parts.map(part=>part[0]),120).forEach((name,i)=>{rest.parts[i][0]=name});
    if(rest.parts.length>10)throw Error("meter: at most 10 parts");
    rest.min=0;
    if(max!=null)rest.max=Math.max(0,num(max,"max"));
    return;
  }
  const k=typeof kind==="string"?read(kind).trim().toLowerCase():"";
  rest.kind=["dial","gauge","arc","radial","circular","round"].includes(k)?"dial":"bar";
  // {known ? amount : null} has nothing to measure yet.
  if(value===null||value===false)return null;
  if(value===undefined)throw Error("meter: value is missing. Give value, or parts");
  rest.value=num(value,"value");
  let low=min==null?0:num(min,"min");
  let high=max==null?undefined:num(max,"max");
  if(high!==undefined&&high<low)[low,high]=[high,low];
  if(typeof marks==="number"||typeof marks==="string")marks=[marks];
  // Numbers alone say where a zone ends and not what it means: they are marks.
  if(Array.isArray(zones)&&zones.length&&zones.every(numeric)){marks=[...(marks===undefined?[]:list(marks,"marks")),...zones];zones=undefined}
  const named=marks===undefined?[]:list(marks,"marks").map(e=>{
    let [a,b,c]=entry(e,["at","value","position"],["text","label","name"],["paint","color","tone"]);
    if(!numeric(a)&&numeric(b))[a,b]=[b,a];
    const text=b==null?"":cut(word(b).trim(),80);
    const p=paint(c);
    return p?[num(a,"the place of a mark"),text,p]:[num(a,"the place of a mark"),text];
  });
  if(named.length>8)throw Error("meter: at most 8 marks");
  // A zone is [upTo, paint], and starts where the one before it ends. People
  // also write [from, to, paint].
  const bands=zones===undefined?[]:list(zones,"zones").map(e=>{
    let [a,b,c]=entry(e,["from","start","min"],["to","upTo","end","max","until"],["paint","color","tone","fill"]);
    if(Array.isArray(e)&&e.length<3){
      if(!numeric(a)&&numeric(b))[a,b]=[b,a];
      return [undefined,num(a,"the end of a zone"),paint(b)??"tint"];
    }
    if(!numeric(b)&&numeric(c))[b,c]=[c,b];
    return [a==null?undefined:num(a,"the start of a zone"),num(b,"the end of a zone"),paint(c)??"tint"];
  }).sort((x,y)=>x[1]-y[1]);
  if(bands.length>8)throw Error("meter: at most 8 zones");
  // The scale holds every zone and every mark. Only the value may lie past it.
  for(const [from,to] of bands){low=Math.min(low,from??low,to);high=Math.max(high??to,to)}
  for(const [at] of named){low=Math.min(low,at);high=Math.max(high??at,at)}
  if(high===undefined)high=low+100;
  if(high===low)high=low+1;
  // One without a start begins where the one that ends before it does.
  bands.forEach((band,i)=>{if(band[0]===undefined)band[0]=i?bands[i-1][1]:low});
  bands.sort((x,y)=>x[0]-y[0]);
  let end=low;
  rest.zones=[];
  for(const [from,to,p] of bands){
    const start=Math.max(end,from??end);
    if(to>start)rest.zones.push([start,to,p]);
    end=Math.max(end,to);
  }
  if(!rest.zones.length)delete rest.zones;
  if(named.length)rest.marks=named;
  rest.min=low;
  rest.max=high;
}`)();
