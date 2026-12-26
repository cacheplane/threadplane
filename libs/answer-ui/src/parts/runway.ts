import * as z from 'zod';
import type { RunwayItem } from '../view/runway.js';
import { stepCount } from '../view/codes.js';
import { guestHabits, paint } from './habits.js';

// <runway label name length unit spans marks remaining margin displaced from
//   stopway clearway thirds holdShort mark step onMark />
// A runway drawn lengthwise to scale, for distances along it. The language
// side: the props a model may write, how the guest turns them into an item,
// and what the host accepts as one.

/** The most bars and the most marks on one runway, and the most characters in the name of one. */
export const runwayMost = 8;
export const runwayLongest = 80;

/** Every prop a model may write on `runway`. The first of each line is its name, the others are habits. */
export const runwayAttributes: readonly string[] = [
  'label', 'title', 'caption',
  'name', 'runway', 'number', 'id', 'designator', 'ends',
  'length', 'runwayLength', 'tora', 'len',
  'unit', 'units',
  'spans', 'bars', 'distances', 'segments', 'sections',
  'marks', 'markers', 'points', 'lines',
  'remaining', 'rest', 'left',
  'margin', 'buffer', 'reserve',
  'displaced', 'displacedThreshold', 'threshold', 'displacement', 'lda',
  'from', 'origin', 'measureFrom', 'reference', 'zero',
  'stopway', 'asda',
  'clearway', 'toda',
  'thirds', 'condition', 'conditions', 'rcc', 'rwycc', 'codes',
  'holdShort', 'lahso', 'holdshort', 'hold', 'holdLine',
  'mark', 'at', 'position', 'aircraft', 'value',
  'step',
  'disabled',
  'onMark', 'onChange', 'onDrag',
  // Read and left out: a runway turned to its heading is a `map`.
  'heading', 'runwayHeading', 'direction', 'wind', 'lights', 'width',
];

/** A mark travels as the value of a chart, so distances keep well inside what that carries. */
const far = 1e6;
const place = z.number().min(-far).max(far);
const length = z.number().gt(0).max(far);
const words = z.string().max(runwayLongest);
const end = z.string().regex(/^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/);
const code = z.number().int().min(0).max(6);

/** The fields of a runway item. Spread them into a strict object beside `tag` and `depth`. */
export const runwayFields = {
  label: z.string().trim().min(1).max(120),
  ends: z.tuple([end, end]).optional(),
  length,
  unit: z.string().trim().min(1).max(12),
  from: z.literal('threshold').optional(),
  spans: z.array(z.tuple([place, place, words, paint])).min(1).max(runwayMost).optional(),
  marks: z
    .array(z.union([z.tuple([place, words]), z.tuple([place, words, paint])]))
    .min(1)
    .max(runwayMost)
    .optional(),
  remaining: z.literal(true).optional(),
  margin: length.optional(),
  displaced: length.optional(),
  stopway: length.optional(),
  clearway: length.optional(),
  thirds: z.tuple([code, code, code]).optional(),
  holdShort: length.optional(),
  mark: place.optional(),
  scrub: z.literal(true).optional(),
  step: length.optional(),
  disabled: z.literal(true).optional(),
};

/** How far the picture reaches, from the lowest distance on it to the highest. */
function reach(p: RunwayItem) {
  const places = [...(p.spans ?? []).flatMap(([from, to]) => [from, to]), ...(p.marks ?? []).map(([at]) => at), p.mark ?? 0];
  return Math.max(p.length + Math.max(p.stopway ?? 0, p.clearway ?? 0), ...places) - Math.min(0, ...places);
}

/** What stops a runway from being drawn, or nothing. Its fields have passed `runwayFields`. */
export function checkRunway(p: RunwayItem): string | undefined {
  const { length, displaced, holdShort, mark } = p;
  if (displaced !== undefined && displaced >= length) return 'runway displaced: the threshold must lie before the end of the runway';
  if (p.from && displaced === undefined) return 'runway from: distances from the threshold need a displaced threshold';
  if ((p.spans ?? []).some(([from, to]) => !(from < to))) return 'runway spans: each must run forward, from a distance to a greater one';
  if (holdShort !== undefined && holdShort >= length) return 'runway holdShort: the line must lie on the runway';
  if (p.margin !== undefined && !p.remaining) return 'runway margin: a margin is for what remains';
  // A strip of a few pixels says nothing about the runway.
  if (reach(p) > 10 * length) return 'runway: its distances reach more than ten times the length of the runway';
  const most = length + (p.stopway ?? 0);
  if (mark !== undefined && (mark < 0 || mark > most)) return 'runway mark: the aircraft must be on the runway or its stopway';
  if (p.scrub && (mark === undefined || p.step === undefined)) return 'runway mark: an aircraft to move needs mark and step';
  // More steps than a slider has places to stop.
  if (p.step !== undefined && most / p.step > 1e5) return 'runway step: too small for the runway';
  return undefined;
}

/** Where the steps of the aircraft count from: the near end, or the displaced threshold when distances do. */
export const runwayOrigin = (p: RunwayItem) => (p.from ? p.displaced ?? 0 : 0);
/**
 * A step a reader may move the aircraft to. It travels as the number of its
 * step: 0 at the near end, one more for every step from where distances
 * count, and the last at the end of the runway or its stopway.
 */
export function acceptsRunwayMark(p: RunwayItem, n: number): boolean {
  if (!p.scrub || p.step === undefined || p.disabled) return false;
  return Number.isInteger(n) && n >= 0 && n <= stepCount(0, p.length + (p.stopway ?? 0), p.step, runwayOrigin(p));
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls with the step a person moved the aircraft to, alone or after a
 * position as a chart code has it. The item measures every distance from the
 * near end of the pavement. With `from="threshold"` the
 * model writes them from the displaced threshold, and gets them back so. It
 * uses the guest's `color` and `read`.
 */
export const runwayGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  const tones=new Map(Object.entries({success:"good",ok:"good",positive:"good",green:"good",warning:"warn",caution:"warn",amber:"warn",yellow:"warn",orange:"warn",danger:"bad",error:"bad",negative:"bad",red:"bad",critical:"bad",note:"info",blue:"info",neutral:"info",white:"paper",black:"ink",gray:"muted",grey:"muted",accent:"signal",primary:"signal",magenta:"signal"}));
  // A paint by any of its names, or nothing for a word that is none.
  const paint=v=>{
    if(typeof v!=="string")return;
    const name=read(v).trim().toLowerCase();
    const p=color(tones.get(name)??name);
    return ["ink","muted","signal","tint","paper","good","warn","bad","info"].includes(p)||/^#[0-9a-f]{6}$/.test(p)?p:undefined;
  };
  // A distance is a number. People also write it with its thousands and its unit: "5,850 ft".
  const written=/^\\s*(-?(?:\\d[\\d,]*\\.?\\d*|\\.\\d+))\\s*([a-z]*)\\s*$/i;
  const numeric=v=>typeof v==="number"?Number.isFinite(v):typeof v==="string"&&written.test(read(v));
  const num=v=>typeof v==="number"?v:parseFloat(written.exec(v)[1].replace(/,/g,""));
  const text=v=>plain(v)?String(read(v)).replace(/\\s+/g," ").trim().slice(0,${runwayLongest}):"";
  const none=v=>v==null||v===false||v==="";

  const name=take("name","runway","number","id","designator","ends");
  const heading=take("heading","runwayHeading","direction");
  take("wind","lights","width");
  // The number painted at an end: 1 to 36, and L, C or R beside a parallel runway.
  const end=v=>{
    const m=/^\\s*(?:rwy|runway)?\\s*(\\d{1,2})\\s*([lrc])?\\s*$/i.exec(plain(v)?String(v):"");
    return m&&Number(m[1])>=1&&Number(m[1])<=36?[m[1],(m[2]??"").toUpperCase()]:undefined;
  };
  const parts=(Array.isArray(name)?name:plain(name)?String(name).split(/[\\/\\-\\u2013]|\\band\\b/i):[]).map(end).filter(Boolean);
  if(!parts.length&&numeric(heading))parts.push([String(Math.round(num(heading)/10)%36||36).padStart(2,"0"),""]);
  if(parts.length){
    const [digits,letter]=parts[0];
    // The other end is half a turn away, and left there is right here.
    const other=parts[1]??[String((Number(digits)+17)%36+1).padStart(2,"0"),letter==="L"?"R":letter==="R"?"L":letter];
    rest.ends=[digits+letter,other[0]+other[1]];
  }
  title();
  if(rest.label===undefined)rest.label=rest.ends?"Runway "+rest.ends[0]:"Runway";

  let unit=take("unit","units");
  let long=take("length","runwayLength","tora","len");
  if(!plain(unit)||!String(unit).trim())unit=typeof long==="string"&&numeric(long)?written.exec(long)[2]:"";
  unit=String(unit).trim().toLowerCase();
  unit=/^(feet|foot|ft\\.?)$/.test(unit)?"ft":/^(met(er|re)s?)$/.test(unit)?"m":String(unit).slice(0,12);
  rest.unit=unit||"ft";
  if(!numeric(long))throw Error("runway length: expected the length of the runway in "+rest.unit+", like length={5850}");
  long=num(long);
  if(!(long>0)||long>${far})throw Error("runway length: "+long+" "+rest.unit+" cannot be drawn. Write how long the runway is, above 0, like length={5850}");
  rest.length=long;

  // A length that is there or not: nothing, or a distance above zero.
  const extra=(v,what,like)=>{
    if(none(v))return 0;
    if(!numeric(v)||num(v)<0)throw Error("runway "+what+": expected a length in "+rest.unit+", like "+what+"={"+like+"}");
    return num(v);
  };
  // Declared distances say the same: what is available for landing, for stopping and for the climb.
  const declared=(v,sign)=>numeric(v)&&sign*(num(v)-long)>0?sign*(num(v)-long):0;
  const lda=take("lda"),asda=take("asda"),toda=take("toda");
  const displaced=extra(take("displaced","displacedThreshold","threshold","displacement"),"displaced",400)||declared(lda,-1);
  const stopway=extra(take("stopway"),"stopway",300)||declared(asda,1);
  const clearway=extra(take("clearway"),"clearway",600)||declared(toda,1);
  if(displaced>=long)throw Error("runway displaced: "+displaced+" "+rest.unit+" is not before the end of a runway of "+long+" "+rest.unit+". Write how far the threshold lies from the near end");
  if(displaced)rest.displaced=displaced;
  if(stopway)rest.stopway=stopway;
  if(clearway)rest.clearway=clearway;
  const origin=take("from","origin","measureFrom","reference","zero");
  const zero=displaced&&typeof origin==="string"&&/thr|land/i.test(read(origin))?displaced:0;
  if(zero)rest.from="threshold";
  // Where a written distance lies from the near end of the pavement.
  const at=(v,what,like)=>{
    if(!numeric(v))throw Error("runway "+what+": expected a distance in "+rest.unit+", like "+like);
    return num(v)+zero;
  };

  const marks=[];
  const mark=(a,label,p,what)=>{
    const tone=paint(p);
    const place=at(a,what,'marks={[[2925, "Abort point"]]}');
    marks.push(tone?[place,text(label),tone]:[place,text(label)]);
  };
  const bars=take("spans","bars","distances","segments","sections");
  if(!none(bars)&&!Array.isArray(bars))throw Error('runway spans: expected a list of [from, to, label], like spans={[[0, 1815, "Ground roll"]]}');
  const spans=[];
  (Array.isArray(bars)?bars:[]).forEach((e,i)=>{
    const what="spans["+i+"]",like='spans={[[0, 1815, "Ground roll"]]}';
    let from,to,label,p;
    if(record(e)){
      [from,to,label,p]=[field(e,"from","start"),field(e,"to","end"),field(e,"label","name","text","title"),field(e,"paint","color","tone","fill")];
      const size=field(e,"length","distance");
      if(to==null&&numeric(size))to=num(size)+(numeric(from)?num(from):0);
    }else if(Array.isArray(e)){
      // Two distances and a name, in the orders people write them. One distance is measured from the start.
      if(numeric(e[0])&&numeric(e[1]))[from,to,label,p]=e;
      else if(numeric(e[0]))[to,label,p]=e;
      else if(numeric(e[1])&&numeric(e[2]))[label,from,to,p]=e;
      else if(numeric(e[1]))[label,to,p]=e;
    }
    if(to==null)throw Error("runway "+what+": expected [from, to, label], like "+like);
    let a=at(from??0,what,like),b=at(to,what,like);
    if(a>b)[a,b]=[b,a];
    // Nothing long is a place.
    if(a===b)return mark(to,label,p,what);
    spans.push([a,b,text(label),paint(p)??"signal"]);
  });
  if(spans.length>${runwayMost})throw Error("runway spans: "+spans.length+" bars are too many to read. Draw ${runwayMost} or fewer");
  if(spans.length)rest.spans=spans;

  let lines=take("marks","markers","points","lines");
  if(numeric(lines))lines=[lines];
  if(!none(lines)&&!Array.isArray(lines))throw Error('runway marks: expected a list of [at, label], like marks={[[2925, "Abort point"]]}');
  // One mark written without its list.
  const single=v=>!Array.isArray(v)&&!record(v);
  if(Array.isArray(lines)&&lines.length>1&&lines.length<4&&single(lines[0])&&single(lines[1])&&numeric(lines[0])!==numeric(lines[1])&&(lines.length<3||paint(lines[2])))lines=[lines];
  (Array.isArray(lines)?lines:[]).forEach((e,i)=>{
    const what="marks["+i+"]";
    if(record(e))return mark(field(e,"at","distance","position","x"),field(e,"label","name","text","title"),field(e,"paint","color","tone"),what);
    if(!Array.isArray(e))return mark(e,"",undefined,what);
    // The name before its place does as well.
    if(!numeric(e[0])&&numeric(e[1]))return mark(e[1],e[0],e[2],what);
    mark(e[0],e[1],e[2],what);
  });
  if(marks.length>${runwayMost})throw Error("runway marks: "+marks.length+" marks are too many to read. Draw ${runwayMost} or fewer");
  if(marks.length)rest.marks=marks;

  const left=take("remaining","rest","left");
  let margin=take("margin","buffer","reserve");
  // "50%" is half of the distance used.
  if(typeof margin==="string"&&/%\\s*$/.test(read(margin)))margin=parseFloat(margin)/100;
  margin=numeric(margin)?num(margin):0;
  if(margin>0)rest.margin=Math.min(${far},margin);
  if(rest.margin||left===true||left==="true"||left===1)rest.remaining=true;

  let codes=take("thirds","condition","conditions","rcc","rwycc","codes");
  if(!none(codes)){
    // "5/5/3" as a report writes it, or one code for all of it.
    if(typeof codes==="string")codes=read(codes).split(/[\\/,\\s]+/).filter(Boolean);
    if(numeric(codes))codes=[codes,codes,codes];
    if(Array.isArray(codes)&&codes.length===1)codes=[codes[0],codes[0],codes[0]];
    const wrong=()=>Error("runway thirds: expected three runway condition codes from 0 (nil) to 6 (dry), like thirds={[5, 5, 3]}");
    if(!Array.isArray(codes)||codes.length!==3)throw wrong();
    rest.thirds=codes.map(v=>{
      const n=numeric(v)?Math.round(num(v)):NaN;
      if(!(n>=0&&n<=6))throw wrong();
      return n;
    });
  }

  const hold=take("holdShort","lahso","holdshort","hold","holdLine");
  if(!none(hold)){
    const line=at(hold,"holdShort","holdShort={4200}");
    if(!(line>0&&line<long))throw Error("runway holdShort: "+num(hold)+" "+rest.unit+" is not on the runway. Write where the line crosses, like holdShort={4200}");
    rest.holdShort=line;
  }

  // The picture is to scale, so all of it has to be near the runway.
  const places=[0,long+Math.max(stopway,clearway),...spans.flatMap(s=>[s[0],s[1]]),...marks.map(m=>m[0])];
  const [low,high]=[Math.min(...places),Math.max(...places)];
  if(high-low>10*long||low<-${far})throw Error("runway: its distances reach from "+(low-zero)+" to "+(high-zero)+" "+rest.unit+", too far to draw a runway of "+long+" "+rest.unit+" to scale. Write every distance in "+rest.unit);

  const still=take("disabled");
  if(still===true||still==="true"||still===1)rest.disabled=true;
  const here=take("mark","at","position","aircraft","value");
  const size=rest.step;
  delete rest.step;
  const move=handlers.onMark??handlers.onChange??handlers.onDrag;
  if(move!==undefined&&typeof move!=="function")throw Error("runway onMark: expected a function that keeps where the aircraft is, like onMark={setAt}");
  const most=long+stopway;
  // The aircraft stays on the pavement. One that is to move starts where distances do.
  if(numeric(here))rest.mark=Math.min(most,Math.max(0,num(here)+zero));
  else if(typeof move==="function")rest.mark=zero;
  if(typeof move!=="function"||rest.mark===undefined)return;
  let step=numeric(size)?num(size):0;
  if(!(step>0)){
    // Fifty feet on a runway measured in feet. Elsewhere a hundredth of it, rounded down to a number that reads well.
    const rough=long/100,power=10**Math.floor(Math.log10(rough));
    step=rest.unit==="ft"&&long>=1000?50:([5,2,1].find(n=>n*power<=rough)??1)*power;
  }
  rest.step=Math.min(${far},Math.max(step,most/1e5));
  rest.scrub=true;
  // The aircraft travels as the number of its step, so its place is exact.
  // Steps count from where distances do: the near end is step 0, and the end
  // of the pavement is the last. The host has the same sum.
  const pace=rest.step,back=Math.ceil(zero/pace-1e-9);
  const base=back>0?Number((zero-back*pace).toPrecision(12)):0;
  const count=Math.max(0,Math.ceil((most-base)/pace-1e-9));
  return (a,b)=>{
    const n=Math.round(Number(b===undefined?a:b));
    if(!(n>=0&&n<=count))return;
    const at=!(n>0)?0:n>=count?most:Number((base+n*pace).toPrecision(12));
    return move(Math.round((at-zero)*1000)/1000);
  };
}`)();
