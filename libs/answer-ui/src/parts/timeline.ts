import * as z from 'zod';
import type { TimelineItem } from '../view/timeline.js';
import { guestDates } from './dates.js';

// The language side of `timeline`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one.

/** Every prop a model may write, with the other names people use for them. */
export const timelineAttributes: readonly string[] = [
  'label',
  'unit',
  'format',
  'spans',
  'ticks',
  'min',
  'max',
  'mark',
  'step',
  'onMark',
  // Habits.
  'title',
  'name',
  'units',
  'type',
  'kind',
  'scale',
  'items',
  'events',
  'bars',
  'rows',
  'data',
  'segments',
  'tasks',
  'axis',
  'labels',
  'start',
  'from',
  'end',
  'to',
  'now',
  'at',
  'cursor',
  'current',
  'value',
  'onChange',
];

/** A mark travels as the value of a chart, so positions keep to what that carries. */
const most = 1e8;
const paint = z.union([
  z.enum(['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);
const place = z.number().min(-most).max(most);
const name = z.string().trim().min(1).max(120);

/** The fields of a timeline item. Spread them into a strict object beside `tag` and `depth`. */
export const timelineFields = {
  label: name,
  unit: z.string().trim().min(1).max(64).optional(),
  format: z.enum(['clock', 'duration', 'date']).optional(),
  min: place,
  max: place,
  spans: z
    .array(z.union([z.tuple([name, place, place, paint]), z.tuple([name, place, place, paint, z.string().min(1).max(120)])]))
    .min(1)
    .max(24),
  ticks: z
    .array(z.union([z.tuple([place]), z.tuple([place, z.string().min(1).max(40)])]))
    .min(1)
    .max(12)
    .optional(),
  mark: place.optional(),
  scrub: z.literal(true).optional(),
  step: z.number().gt(0).max(2 * most).optional(),
};

/** What stops a timeline from being drawn, or nothing. Its fields have passed `timelineFields`. */
export function checkTimeline(p: TimelineItem): string | undefined {
  const { min, max, spans, ticks = [], mark } = p;
  if (!(min < max)) return 'timeline: max must be above min';
  if (spans.some(([, from, to]) => from > to || from < min || to > max))
    return 'timeline: spans must run forward, from min to max';
  if (ticks.some(([at]) => at < min || at > max)) return 'timeline: ticks must lie from min to max';
  if (mark !== undefined && (mark < min || mark > max)) return 'timeline: mark must lie from min to max';
  if (p.scrub && (mark === undefined || p.step === undefined)) return 'timeline: a mark to move needs mark and step';
  // More steps than a slider has places to stop.
  if (p.step !== undefined && (max - min) / p.step > 1e5) return 'timeline: step is too small for the axis';
  return undefined;
}

/** A position a person may move the mark to: on the axis, and on a step from its start. */
export function acceptsTimelineMark(p: TimelineItem, at: number): boolean {
  if (!p.scrub || p.step === undefined || !(at >= p.min && at <= p.max)) return false;
  const steps = (at - p.min) / p.step;
  return at === p.max || Math.abs(steps - Math.round(steps)) * p.step <= 1e-3;
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls with the position a person moved the mark to. It uses the guest's
 * `word`, `list`, `color` and `read`.
 */
export const timelineGuest = `(rest,children,handlers)=>{
  // The first name is ours. The others are what people also call it.
  const take=(...names)=>{
    let found;
    for(const n of names){if(found===undefined&&rest[n]!==undefined)found=rest[n];delete rest[n]}
    return found;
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
  // Without a name it says what it is.
  let label=take("label","title","name");
  if(label==null||label===false||!word(label).trim())label="Timeline";
  const unit=take("unit","units");
  const kind=take("format","type","kind","scale");
  const spans=take("spans","items","events","bars","rows","data","segments","tasks");
  const ticks=take("ticks","axis","labels");
  const low=take("min","start","from");
  const high=take("max","end","to");
  // {started && now} is no mark before it has started.
  const mark=take("mark","now","at","cursor","current","value");
  const step=rest.step;
  delete rest.step;
  rest.label=word(label).trim().slice(0,120);
  if(unit!=null&&word(unit).trim())rest.unit=word(unit).trim().slice(0,64);
  const k=typeof kind==="string"?read(kind).trim().toLowerCase():"";
  let format=["clock","time","hh:mm","24h","day"].includes(k)?"clock":["duration","elapsed","mm:ss","timer","stopwatch"].includes(k)?"duration":undefined;
${guestDates}
  // How many places are dates, how many are not, and whether a date has a time of day.
  let dates=0,plain=0,timed=false;
  // What one position is in seconds, for a time written with colons.
  const u=rest.unit===undefined?"":read(rest.unit).toLowerCase();
  const each=()=>format!=="duration"?60:/^(h|hr|hrs|hours?)$/.test(u)?3600:/^(m|min|mins|minutes?)$/.test(u)?60:1;
  let written=false;
  // How many places are times written with colons.
  let times=0;
  // A position is a number. People also write a time: 14:30 is minutes since
  // midnight on a clock, and a minute and a half is 1:30.
  const numeric=v=>typeof v==="number"||typeof v==="string"&&(/^\\s*\\d{1,3}:[0-5]\\d(:[0-5]\\d)?\\s*[zZ]?\\s*$/.test(read(v))||calendar(v)!==undefined||read(v).trim()!==""&&Number.isFinite(Number(v)));
  const at=(v,what)=>{
    const day=calendar(v);
    if(day!==undefined){dates++;if(day%1)timed=true;return day}
    plain++;
    if(typeof v==="string"){
      const m=/^\\s*(\\d{1,3}):([0-5]\\d)(?::([0-5]\\d))?\\s*[zZ]?\\s*$/.exec(read(v));
      if(m){
        if(format===undefined)format="clock";
        written=true;
        times++;
        const [a,b,c]=[Number(m[1]),Number(m[2]),Number(m[3]??0)];
        // On a clock, and for hours and minutes, the first number is hours.
        if(m[3]===undefined&&each()===1)return a*60+b;
        return (a*3600+b*60+c)/each();
      }
      if(read(v).trim()!=="")v=Number(v);
    }
    if(typeof v!=="number"||!Number.isFinite(v))throw Error("timeline: "+what+" must be a number, a time such as \\"14:30\\" or a date such as \\"2022-09-17\\"");
    if(Math.abs(v)>${most})throw Error("timeline: "+what+" is too far from zero. Count from a start, in a larger unit");
    return v;
  };
  // Times of day that go past midnight go on into the next day.
  let day=0,latest=-Infinity;
  const later=v=>{
    if(format!=="clock"||!written)return v;
    if(v+day<latest-720)day+=1440;
    latest=Math.max(latest,v+day);
    return v+day;
  };
  // {late && ["Late", 9, 12]} is nothing where it is not late.
  const there=e=>e!=null&&e!==false&&e!==true;
  const drawn=(Array.isArray(spans)?spans.filter(there):list(spans,"spans")).map(e=>{
    let [name,from,to,p,detail]=entry(e,["name","label","text","title"],["from","start","at"],["to","end"],["paint","color","tone","fill"],["detail","note","description"]);
    // Numbers first and the name after them: [from, to, name].
    if(Array.isArray(e)&&typeof name==="number"){
      const words=e.findIndex(v=>typeof v==="string"&&!numeric(v));
      if(words>0)[name,from,to,p,detail]=[e[words],...e.slice(0,words),...e.slice(words+1)];
    }
    if(name==null||!word(name).trim())throw Error("timeline: spans are [name, from, to]");
    // A moment with a paint: [name, at, paint].
    if(to!=null&&!numeric(to))[to,p,detail]=[undefined,to,p];
    written=false;
    const start=later(at(from,"the start of a span"));
    let end=start;
    if(to!=null){
      written=false;
      end=at(to,"the end of a span");
      if(format==="clock"&&written)end+=day;
    }
    // An end before its start is on the next day of a clock. Elsewhere the two were swapped.
    if(end<start&&format==="clock")end+=1440*Math.ceil((start-end)/1440);
    const first=Math.min(start,end);
    // Words where a paint goes say more about the span.
    if(paint(p)===undefined&&detail==null&&typeof p==="string"&&/[^a-z]/.test(read(p).trim()))detail=p;
    const more=detail==null?"":word(detail).trim().slice(0,120);
    const span=[word(name).trim().slice(0,120),first,Math.max(start,end),paint(p)??"signal"];
    if(more)span.push(more);
    return span;
  });
  if(!drawn.length)throw Error("timeline: spans are empty");
  if(drawn.length>24)throw Error("timeline: at most 24 spans");
  rest.spans=drawn;
  let min=Math.min(...drawn.map(s=>s[1])),max=Math.max(...drawn.map(s=>s[2]));
  // A time of day on the axis is on the day that puts it among the spans.
  const near=(v,low=min,high=max)=>{
    if(format==="clock"&&written)for(let d=v;d<=high;d+=1440)if(d>=low)return d;
    return v;
  };
  const point=(v,what)=>{written=false;return near(at(v,what))};
  // Ticks are in order, so one before the last is on the day after it.
  let last=-Infinity;
  const named=!there(ticks)?[]:list(ticks,"ticks").filter(there).map(e=>{
    let [a,b]=entry(e,["at","value","position"],["text","label","name"]);
    // A name without a place yet.
    if(a==null&&(Array.isArray(e)?e:Object.values(e)).some(v=>v==null))return;
    if(!numeric(a)&&numeric(b))[a,b]=[b,a];
    const text=b==null?"":word(b).trim().slice(0,40);
    let place=point(a,"the place of a tick");
    if(format==="clock"&&written)while(place<last)place+=1440;
    last=place;
    return text?[place,text]:[place];
  }).filter(Boolean);
  if(named.length>12)throw Error("timeline: at most 12 ticks");
  if(named.length)rest.ticks=named;
  // The axis holds every span, every tick and the mark.
  const ends=[...named.map(t=>t[0])];
  if(low!=null)ends.push(point(low,"min"));
  if(high!=null){
    let end=point(high,"max");
    if(format==="clock"&&written)while(end<min)end+=1440;
    ends.push(end);
  }
  const move=handlers.onMark??handlers.onChange;
  // The answer gets a time back as it writes the mark, or its spans where it has none yet.
  let telling=times>0;
  // A time of day is on the day that puts it among the spans, or else on the rest of the axis.
  const reaches=[[min,max],[Math.min(min,...ends),Math.max(max,...ends)]];
  const onAxis=v=>{
    for(const [low,high] of reaches){const d=near(v,low,high);if(d>=low&&d<=high)return d}
    return v;
  };
  let here;
  if(there(mark)){
    const before=times;
    written=false;
    here=onAxis(at(mark,"mark"));
    telling=times>before;
  }
  if(here===undefined&&typeof move==="function")here=min;
  if(here!==undefined)ends.push(here);
  // One axis counts one thing: days of the calendar, or numbers.
  if(dates&&plain)throw Error("timeline: some places are dates and some are not. Write every place as a date such as \\"2022-09-17\\", or every place as a number");
  if(dates)format="date";
  min=Math.min(min,...ends);max=Math.max(max,...ends);
  if(max===min){min-=1;max+=1}
  rest.min=min;rest.max=max;
  if(format)rest.format=format;
  if(here!==undefined)rest.mark=here;
  if(typeof move!=="function"||here===undefined)return;
  // A hundredth of the axis, rounded down to a number that reads well.
  let size=step==null?0:Number(read(step));
  if(format==="date"){
    // A date moves by whole days, or by the answer's own count of days. One
    // with a time of day moves by a part of a day that a clock shows.
    if(!(size>0))size=timed?([1440,720,360,180,60,30,15,10,5,2].find(s=>s/1440<=(max-min)/100)??1)/1440:1;
    if(size<1)timed=true;
  }else if(!(size>0)){
    const rough=(max-min)/100;
    if(format){
      const unit=each();
      size=([3600,1800,900,600,300,120,60,30,15,10,5,2,1].find(s=>s/unit<=rough&&(format!=="clock"||s>=60))??(format==="clock"?60:1))/unit;
    }else{
      const power=10**Math.floor(Math.log10(rough));
      size=([5,2,1].find(n=>n*power<=rough)??1)*power;
    }
  }
  const pace=format==="date"&&!timed?Math.max(Math.round(size),Math.ceil((max-min)/1e5)):Math.max(size,(max-min)/1e5);
  rest.step=pace;
  rest.scrub=true;
  // The mark travels as the number of its step from the start, so a place is
  // exact whatever the axis counts. The last step is the end of the axis.
  const count=Math.max(0,Math.ceil((max-min)/pace-1e-9));
  // The answer gets a date or a time of day as it would write one. A time that would be read as that of
  // another day of the axis has its hours counted on, as 25:30.
  const clocked=v=>{
    const all=Math.round(v*60);
    const text=n=>two(Math.floor(n/3600))+":"+two(Math.floor(n/60)%60)+(n%60?":"+two(n%60):"");
    if(all<0||all>=3600000)return v;
    written=true;
    return text(Math.abs(onAxis(all%86400/60)-all/60)<1e-6?all%86400:all);
  };
  const told=v=>format==="date"?dated(v,timed):format==="clock"&&telling?clocked(v):v;
  return n=>{n=Math.round(n);return move(told(!(n>0)?min:n>=count?max:Number((min+n*pace).toPrecision(12))))};
}`;
