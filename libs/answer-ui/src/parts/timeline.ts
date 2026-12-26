import * as z from 'zod';
import type { TimelineItem } from '../view/timeline.js';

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
  const mark=take("mark","now","at","cursor","current","value");
  const step=rest.step;
  delete rest.step;
  rest.label=word(label).trim().slice(0,120);
  if(unit!=null&&word(unit).trim())rest.unit=word(unit).trim().slice(0,64);
  const k=typeof kind==="string"?read(kind).trim().toLowerCase():"";
  let format=["clock","time","hh:mm","24h","day"].includes(k)?"clock":["duration","elapsed","mm:ss","timer","stopwatch"].includes(k)?"duration":undefined;
  // Days from 1970-01-01 to a day of the calendar, and back. The guest has no
  // clock and no zones: a date is the day it names, wherever it is read.
  const days=(y,m,d)=>{
    if(m<3)y-=1;
    const era=Math.floor(y/400),yoe=y-era*400,doy=Math.floor((153*(m>2?m-3:m+9)+2)/5)+d-1;
    return era*146097+yoe*365+Math.floor(yoe/4)-Math.floor(yoe/100)+doy-719468;
  };
  const civil=n=>{
    n+=719468;
    const era=Math.floor(n/146097),doe=n-era*146097,yoe=Math.floor((doe-Math.floor(doe/1460)+Math.floor(doe/36524)-Math.floor(doe/146096))/365);
    const doy=doe-(365*yoe+Math.floor(yoe/4)-Math.floor(yoe/100)),mp=Math.floor((5*doy+2)/153),m=mp<10?mp+3:mp-9;
    return [yoe+era*400+(m<3?1:0),m,doy-Math.floor((153*mp+2)/5)+1];
  };
  const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
  // How many places are dates, how many are not, and whether a date has a time of day.
  let dates=0,plain=0,timed=false;
  // A date as people write one: 2022-09-17, with a time after it, a month as
  // 2022-09, or the month by its name. A day past the end of its month is the last of it.
  const calendar=v=>{
    if(typeof v!=="string")return;
    const text=read(v).trim();
    let y,m,d=1,minutes=0;
    const iso=/^(\\d{4})[-\\/](\\d{1,2})(?:[-\\/](\\d{1,2}))?(?:[T ]\\s*(\\d{1,2}):([0-5]\\d)(?::[0-5]\\d(?:\\.\\d+)?)?)?\\s*(?:Z|[+-]\\d\\d:?\\d\\d)?$/i.exec(text);
    const named=iso?null:/^(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?([a-z]{3,9})\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?)?,?\\s+(\\d{4})$/i.exec(text);
    if(iso){
      [y,m]=[Number(iso[1]),Number(iso[2])];
      if(iso[3]!==undefined)d=Number(iso[3]);
      if(iso[4]!==undefined)minutes=Number(iso[4])*60+Number(iso[5]);
    }else if(named&&!(named[1]&&named[3])){
      m=months.findIndex(name=>name.startsWith(named[2].toLowerCase()))+1;
      y=Number(named[4]);
      d=Number(named[1]??named[3]??1);
    }else return;
    if(!(y>=1&&m>=1&&m<=12&&d>=1&&d<=31&&minutes<1440))return;
    const first=days(y,m,1);
    return Math.min(first+d-1,days(m<12?y:y+1,m<12?m+1:1,1)-1)+minutes/1440;
  };
  // What one position is in seconds, for a time written with colons.
  const u=rest.unit===undefined?"":read(rest.unit).toLowerCase();
  const each=()=>format!=="duration"?60:/^(h|hr|hrs|hours?)$/.test(u)?3600:/^(m|min|mins|minutes?)$/.test(u)?60:1;
  let written=false;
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
  const drawn=list(spans,"spans").map(e=>{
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
  const near=v=>{
    if(format==="clock"&&written)for(let d=v;d<=max;d+=1440)if(d>=min)return d;
    return v;
  };
  const point=(v,what)=>{written=false;return near(at(v,what))};
  // Ticks are in order, so one before the last is on the day after it.
  let last=-Infinity;
  const named=ticks===undefined?[]:list(ticks,"ticks").map(e=>{
    let [a,b]=entry(e,["at","value","position"],["text","label","name"]);
    if(!numeric(a)&&numeric(b))[a,b]=[b,a];
    const text=b==null?"":word(b).trim().slice(0,40);
    let place=point(a,"the place of a tick");
    if(format==="clock"&&written)while(place<last)place+=1440;
    last=place;
    return text?[place,text]:[place];
  });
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
  let here=mark==null?undefined:point(mark,"mark");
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
  // The answer gets a date as it would write one, which also compares in order as text.
  const two=n=>String(n).padStart(2,"0");
  const told=v=>{
    if(format!=="date")return v;
    const all=Math.round(v*1440),day=Math.floor(all/1440),time=all-day*1440,[y,m,d]=civil(day);
    return String(y).padStart(4,"0")+"-"+two(m)+"-"+two(d)+(timed?"T"+two(Math.floor(time/60))+":"+two(time%60):"");
  };
  return n=>{n=Math.round(n);return move(told(!(n>0)?min:n>=count?max:Number((min+n*pace).toPrecision(12))))};
}`;
