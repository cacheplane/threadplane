import * as z from 'zod';
import { handleBase } from '../view/codes';
import { guestCut } from './habits.js';

// A plot: lines, regions and points on two numeric axes. This file is its
// language side: the props a model may write, the fixed item the host
// validates and draws, and the guest code that turns the first into the second.

/**
 * A handle's place travels as one number: its step across, plus this many
 * times its step up. The largest is just under what a chart code carries.
 */
export const plotBase = handleBase;
/** How many steps a handle has along one axis, at most. */
export const plotSteps = plotBase - 1;
/** How many a mark has, which travels alone. A slider stops at no more places. */
export const plotSlides = 1e5;

/** Every prop a model may write on `plot`, with the names of its habits. */
export const plotAttributes: readonly string[] = [
  'label',
  'title',
  'x',
  'y',
  'xLabel',
  'yLabel',
  'xTitle',
  'yTitle',
  'xAxis',
  'yAxis',
  'xUnit',
  'yUnit',
  'unit',
  'lines',
  'series',
  'points',
  'areas',
  'regions',
  'dots',
  'markers',
  'rules',
  'limits',
  'handle',
  'mark',
  'gap',
  'step',
  'stepX',
  'stepY',
  'xMin',
  'xMax',
  'yMin',
  'yMax',
  'minX',
  'maxX',
  'minY',
  'maxY',
  'xRange',
  'yRange',
  'xTicks',
  'yTicks',
  'logX',
  'logY',
  'log',
  'xScale',
  'yScale',
  'disabled',
  'onMark',
  'onDrag',
  'onChange',
];

// A little past what the guest lets through, for an axis that it widened.
const amount = z.number().min(-1e101).max(1e101);
const name = z.string().max(120);
const paint = z.union([
  z.enum(['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);
const point = z.tuple([amount, amount]);
const axis = z.enum(['x', 'y']);
const steps = z.int().min(0).max(plotSteps);
const slides = z.int().min(0).max(plotSlides);
/** A point of a line, or a place on the x axis where it has no value. */
const sample = z.tuple([amount, amount.nullable()]);
/** The most ticks of one axis. A list of more keeps every so many. */
const mostTicks = 24;
const ticks = z
  .array(z.union([amount, z.tuple([amount, z.string().min(1).max(24)])]))
  .min(1)
  .max(mostTicks);
const mostLines = 12;
const mostAreas = 6;
// More short lines share the original budget of six full lines.
const mostLinePoints = 1536;
const mostRules = 8;
const series = <P extends z.ZodType>(at: P, least: number, most: number) => {
  const points = z.array(at).min(least).max(256);
  return z
    .array(z.union([z.tuple([name, points]), z.tuple([name, points, paint])]))
    .max(most);
};
// A place among the lines and, after the last of them, among the rules.
const level = z.int().min(0).max(mostLines + mostRules - 1);

/**
 * The fields of a plot item, without `tag` and `depth`. All are optional
 * here, so that they can lie beside the fields of other tags. `checkPlot`
 * says which of them a plot cannot do without.
 */
export const plotFields = {
  label: z.string().trim().min(1).max(120).optional(),
  xTitle: name.optional(),
  yTitle: name.optional(),
  lines: series(sample, 1, mostLines).optional(),
  areas: series(point, 3, mostAreas).optional(),
  dots: z
    .array(z.union([z.tuple([name, amount, amount]), z.tuple([name, amount, amount, paint])]))
    .max(12)
    .optional(),
  rules: z
    .array(z.union([z.tuple([name, axis, amount]), z.tuple([name, axis, amount, paint])]))
    .max(mostRules)
    .optional(),
  handle: point.optional(),
  mark: amount.optional(),
  gap: z.tuple([level, level, name]).optional(),
  xMin: amount.optional(),
  xMax: amount.optional(),
  yMin: amount.optional(),
  yMax: amount.optional(),
  xTicks: ticks.optional(),
  yTicks: ticks.optional(),
  logX: z.literal(true).optional(),
  logY: z.literal(true).optional(),
  scrub: z.literal(true).optional(),
  // With an end that is no whole number of steps from the others, how far one step is.
  slide: z.union([z.tuple([amount, amount, slides]), z.tuple([amount, amount, slides, amount.positive()])]).optional(),
  drag: z.literal(true).optional(),
  // The same across and up, and zero for the one whose places are evenly apart.
  grid: z
    .union([
      z.tuple([amount, amount, steps, amount, amount, steps]),
      z.tuple([amount, amount, steps, amount, amount, steps, amount.nonnegative(), amount.nonnegative()]),
    ])
    .optional(),
  disabled: z.boolean().optional(),
};
export type PlotFields = {
  [K in keyof typeof plotFields]?: z.infer<(typeof plotFields)[K]>;
};

/** Whether so many steps lie between two ends: evenly, or on whole numbers of a step with the ends besides. */
function paced(from: number, to: number, count: number, step = 0) {
  if (!(from <= to) || (from === to) !== (count === 0)) return false;
  return !step || Math.ceil(to / step - 1e-9) - Math.floor(from / step + 1e-9) === count;
}

/** Why this item cannot be drawn, or nothing when it can. */
export function checkPlot(p: PlotFields): string | undefined {
  const { lines = [], areas = [], dots = [], rules = [], handle, slide, grid } = p;
  if (!p.label) return 'plot label: a plot needs a name';
  if (!lines.length && !areas.length && !dots.length && !handle)
    return 'plot lines: there is nothing to draw';
  const total = lines.reduce((n, [, points]) => n + points.length, 0);
  if (total > mostLinePoints)
    return `plot lines: takes at most ${mostLinePoints} points in total, and this has ${total}`;
  // The guest leaves a line as much as it needs: a gap is one entry, between two values.
  const empty = (point?: readonly [number, number | null]) => !point || point[1] === null;
  if (lines.some(([, points]) => points.some((point, i) => empty(point) && (empty(points[i - 1]) || empty(points[i + 1])))))
    return 'plot lines: a gap in a line is one entry between two values';
  for (const [prop, log, low, high, ticks = []] of [
    ['x', p.logX, p.xMin, p.xMax, p.xTicks],
    ['y', p.logY, p.yMin, p.yMax, p.yTicks],
  ] as const) {
    if (low === undefined || high === undefined || !(low < high))
      return `plot ${prop}Min: the ${prop} axis needs a start below its end`;
    const at = ticks.map((tick) => (typeof tick === 'number' ? tick : tick[0]));
    if (at.some((value, i) => value < low || value > high || (i && value <= at[i - 1])))
      return `plot ${prop}Ticks: ticks must lie on the axis, each past the one before`;
    if (!log) continue;
    const values = [
      low,
      ...[...lines, ...areas].flatMap(([, points]) =>
        points.flatMap(([x, y]) => (y === null ? [] : [prop === 'x' ? x : y]))
      ),
      ...dots.map((dot) => dot[prop === 'x' ? 1 : 2]),
      ...rules.flatMap(([, axis, value]) => (axis === prop ? [value] : [])),
      ...(handle ? [handle[prop === 'x' ? 0 : 1]] : []),
    ];
    if (values.some((value) => !(value > 0)))
      return `plot log${prop.toUpperCase()}: a log axis has no place for zero or less`;
  }
  // Lines and regions are cut off at the axes. What has one place is on them.
  const { xMin = 0, xMax = 0, yMin = 0, yMax = 0 } = p;
  if (p.mark !== undefined && (p.mark < xMin || p.mark > xMax))
    return 'plot mark: the mark is outside the x axis';
  if (p.gap) {
    const [from, to] = p.gap;
    const levels = [...lines.map(() => 'y'), ...rules.map((rule) => rule[1])];
    if (p.mark === undefined) return 'plot gap: a gap is at the mark, and there is none';
    if (from === to || levels[from] !== 'y' || levels[to] !== 'y')
      return 'plot gap: a gap is between two lines, or a line and a rule across the plot';
  }
  if (handle && (handle[0] < xMin || handle[0] > xMax || handle[1] < yMin || handle[1] > yMax))
    return 'plot handle: the handle is outside the axes';
  if (!p.scrub !== !slide || (p.scrub && p.mark === undefined))
    return 'plot onMark: a mark to slide needs its place and its steps';
  if (slide) {
    const [from, to, count, step] = slide;
    if (!paced(from, to, count, step))
      return 'plot onMark: the steps of the mark do not fit its range';
    if (p.mark === undefined || p.mark < from || p.mark > to)
      return 'plot mark: the mark is outside the range it slides in';
  }
  if (!p.drag !== !grid || (p.drag && !handle))
    return 'plot onDrag: a handle to drag needs its place and its steps';
  if (grid)
    for (const at of [0, 3])
      if (!paced(grid[at], grid[at + 1], grid[at + 2], grid[6 + at / 3]))
        return 'plot onDrag: the steps of the handle do not fit its axes';
  return undefined;
}

/**
 * Guest code: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, in `rest` itself, and returns
 * what the host calls when the reader moves something: `(0, n)` for the mark
 * on its step `n`, and `(1, nx + plotBase * ny)` for the handle on step `nx`
 * across and `ny` up. The guest turns the steps back into amounts, so the
 * answer gets exactly the numbers the page shows.
 *
 * It uses `word`, `color` and `read` of the JSX runtime.
 */
export const plotGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestCut}
  const fail=(prop,why)=>{throw Error("plot "+prop+": "+why)};
  // What the model wrote under one of these names. The first one counts.
  const take=(...names)=>{
    let got;
    for(const key of names){if(got===undefined&&rest[key]!=null)got=rest[key];delete rest[key]}
    return got;
  };
  const rows=(v,prop)=>{if(!Array.isArray(v))fail(prop,"expected a list");return v};
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  // {show && ["Limit", 65]} is nothing where it is not shown. Whether something was left out, the gap has to know.
  // What is undefined is a name that was not written right, until a control has been moved.
  let absent=false,few,slip=false;
  const begun=!!(handlers&&handlers.begun);
  const slips=e=>e===undefined||(Array.isArray(e)?e:record(e)?Object.values(e):[]).includes(undefined);
  const there=e=>{if(e!=null&&e!==false&&e!==true&&!(Array.isArray(e)&&!e.length))return true;absent=true;if(e===undefined)slip=true;return false};
  // Whether an entry has a place in it for something that is not there yet, as in ["You", null, null].
  const unset=e=>(Array.isArray(e)?e:record(e)?Object.values(e):[]).some(v=>v==null);
  // The fields of a record carry a dollar sign.
  const field=(v,...names)=>{for(const key of names)if(v["$"+key]!=null)return v["$"+key]};
  // A number, also one in a text, as toFixed leaves it. One too far off to draw is as far off as a place can be: the page says that it is more.
  const num=v=>{if(typeof v==="string"&&read(v).trim()!=="")v=Number(v);return typeof v==="number"&&Number.isFinite(v)?Math.min(1e100,Math.max(-1e100,v)):v};
  const fin=v=>typeof v==="number"&&Math.abs(v)<=1e100;
  const title=(v,prop)=>{
    if(v==null)return "";
    if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")fail(prop,"a name is text");
    return word(v).trim();
  };
  const quoted=(text,i)=>text?'"'+cut(text,120)+'"':"number "+(i+1);
  const tidy=v=>Number(v.toPrecision(12));
  // The paints, and the words people use for them.
  const paints={ink:"ink",black:"ink",muted:"muted",gray:"muted",grey:"muted",signal:"signal",accent:"signal",primary:"signal",tint:"tint",paper:"paper",white:"paper",
    good:"good",success:"good",ok:"good",positive:"good",green:"good",
    warn:"warn",warning:"warn",caution:"warn",amber:"warn",yellow:"warn",orange:"warn",
    bad:"bad",danger:"bad",error:"bad",negative:"bad",red:"bad",critical:"bad",
    info:"info",note:"info",blue:"info",neutral:"info"};
  // A paint that is none of them is left out, and the host picks one.
  const paint=v=>{
    if(typeof v!=="string")return;
    v=color(v);
    if(/^#[0-9a-f]{6}$/.test(read(v)))return v;
    const key=read(v).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(paints,key)?paints[key]:undefined;
  };
  // A point that is written without a value, as people write data that is missing.
  const blank=at=>at==null||at===false||(Array.isArray(at)?at.length>1&&(at[0]==null||at[1]==null):record(at)&&["$x","$y"].some(key=>key in at&&at[key]==null));
  // A height that is none, as a sum leaves it (0/0, 1/0), as a file has it ("", "n/a") or as a record leaves it out.
  const none=at=>{
    const y=Array.isArray(at)?at[1]:record(at)?field(at,"y"):at;
    if(y===undefined)return record(at)&&Object.keys(at).length===1;
    return y===false||typeof y==="number"&&!Number.isFinite(y)||typeof y==="string"&&/^(?:[-\\u2013\\u2014.?]*|n\\/?a|nan|null|none)$/i.test(read(y).trim());
  };
  // Points as pairs, as records with x and y, or as heights alone, one per place.
  // A blank one is left out. Where it says the place, a line has a gap there: [x, null].
  const points=(v,prop,who)=>{
    const all=rows(v,prop),heights=!all.some(at=>Array.isArray(at)||record(at));
    const odd=i=>fail(prop,who+" has a point that is not two finite numbers, at place "+(i+1)+". Write null for a value that is missing");
    let lost;
    const kept=all.map((at,i)=>{
      const [x,y]=Array.isArray(at)?[num(at[0]),num(at[1])]:record(at)?[num(field(at,"x")),num(field(at,"y"))]:[heights||!blank(at)?i:undefined,num(at)];
      if(blank(at))return prop==="lines"&&fin(x)?[x,null]:undefined;
      if(prop==="lines"&&fin(x)&&none(at)){if(lost===undefined)lost=i;return [x,null]}
      if(!fin(x)||!fin(y))odd(i);
      return [x,y];
    }).filter(Boolean);
    // One that has no height anywhere is a mistake.
    if(lost!==undefined&&kept.every(([,y])=>y===null))odd(lost);
    // It begins and ends at a value, and has one gap where several are missing.
    const out=kept.filter(([,y],i)=>y!==null||i&&kept[i-1][1]!==null);
    if(out.length&&out[out.length-1][1]===null)out.pop();
    return out;
  };
  // Too many points for a line: keep the lowest and the highest of each stretch, and the gaps between those that are kept.
  const thin=pts=>{
    if(pts.length<=256)return pts;
    const pick=parts=>{
      const kept=[0],size=(pts.length-2)/parts;
      for(let b=0;b<parts;b++){
        let low=-1,high=-1;
        for(let i=1+Math.floor(b*size);i<1+Math.floor((b+1)*size);i++){
          if(pts[i][1]===null)continue;
          if(low<0||pts[i][1]<pts[low][1])low=i;
          if(high<0||pts[i][1]>pts[high][1])high=i;
        }
        if(low<0)continue;
        kept.push(Math.min(low,high));
        if(low!==high)kept.push(Math.max(low,high));
      }
      kept.push(pts.length-1);
      return kept.flatMap((at,k)=>{
        for(let i=k?kept[k-1]+1:at;i<at;i++)if(pts[i][1]===null)return [pts[i],pts[at]];
        return [pts[at]];
      });
    };
    const out=pick(127);
    return out.length>256?pick(63):out;
  };
  // Too many corners for a region: keep every so many.
  const sparse=pts=>pts.length<=256?pts:Array.from({length:256},(_,i)=>pts[Math.round(i*(pts.length-1)/255)]);
  const series=(v,prop,least,most)=>{
    if(v==null)return [];
    let all=rows(v,prop);
    const parts=e=>Array.isArray(e)
      ?Array.isArray(e[1])&&!Array.isArray(e[0])&&!record(e[0])?[e[0],e[1],e[2]]:Array.isArray(e[0])||record(e[0])?["",e]:undefined
      :record(e)&&field(e,"points","data","values")!==undefined?[field(e,"name","label"),field(e,"points","data","values"),field(e,"paint","color","stroke","fill")]:undefined;
    // One series without the list around it, or one list of points without a name.
    const spot=e=>typeof e==="number"||record(e)&&field(e,"x")!==undefined||Array.isArray(e)&&e.length&&e.length<4&&e.every(v=>typeof v==="number"||v===null&&e.length===2&&e.some(v=>v!==null)||typeof v==="string"&&Number(read(v)||"x")===Number(v));
    const first=all.find(there);
    if(typeof all[0]==="string"&&Array.isArray(all[1]))all=[all];
    else if(all.length&&!parts(first)&&spot(first))all=[["",all]];
    // One whose points are all blank is not there yet either.
    all=all.filter((e,i)=>{
      if(!there(e))return false;
      const [name,pts]=parts(e)??[];
      if(!Array.isArray(pts)||pts.length>=least&&!pts.every(blank))return true;
      if(pts.some(slips))slip=true;
      // Nor is one with too few, as where a control has only begun to build it. Where the answer begins it may be a mistake.
      if(pts.length&&pts.length<least&&!few)few=[pts.length,prop,quoted(title(name,prop),i)+" needs "+(least>1?least+" points":"a point")+" or more, and has "+pts.length];
      absent=true;
      return false;
    });
    if(all.length>most)fail(prop,"takes at most "+most+", and this has "+all.length);
    return all.map((e,i)=>{
      const got=parts(e);
      if(!got)fail(prop,"each one is [name, points], and number "+(i+1)+" is not");
      const text=title(got[0],prop),who=quoted(text,i);
      const pts=points(got[1],prop,who);
      if(pts.length<least&&begun){absent=true;return}
      if(pts.length<least)fail(prop,who+" needs "+(least>1?least+" points":"a point")+" or more, and has "+pts.length);
      const tone=paint(got[2]),kept=prop==="lines"?thin(pts):sparse(pts);
      return tone?[text,kept,tone]:[text,kept];
    }).filter(Boolean);
  };
  // One thing without the list around it.
  const each=(v,prop,most)=>{
    if(v==null)return [];
    let all=rows(v,prop);
    if(all.some(e=>Array.isArray(e)||record(e))||!all.some(there))all=all.filter(there);
    else all=[all];
    if(all.length>most)fail(prop,"takes at most "+most+", and this has "+all.length);
    return all;
  };
  const dotted=v=>each(v,"dots",12).map((e,i)=>{
    let text,x,y,tone;
    if(record(e)){text=field(e,"name","label","text");x=field(e,"x");y=field(e,"y");tone=field(e,"paint","color","fill")}
    else if(!Array.isArray(e))fail("dots","each one is [name, x, y], and number "+(i+1)+" is not");
    // The name first, or the place first.
    else if(typeof e[0]==="number"||e[0]==null&&typeof e[2]==="string"&&!fin(num(e[2])))[x,y,text,tone]=e;
    else [text,x,y,tone]=e;
    // It has no place yet.
    if((x==null||y==null)&&unset(e)){if(slips(e))slip=true;return}
    text=title(text,"dots");x=num(x);y=num(y);
    if(!fin(x)||!fin(y))fail("dots",quoted(text,i)+" needs two finite numbers, as in [name, x, y]");
    tone=paint(tone);
    return tone?[text,x,y,tone]:[text,x,y];
  }).filter(Boolean);
  const sides={x:"x",y:"y",vertical:"x",horizontal:"y"};
  const side=v=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(sides,read(v).trim().toLowerCase())?sides[v.trim().toLowerCase()]:undefined;
  const ruled=v=>each(v,"rules",${mostRules}).map((e,i)=>{
    let text,axis,value,tone;
    if(record(e)){
      text=field(e,"name","label","text");axis=field(e,"axis");value=field(e,"value","at");tone=field(e,"paint","color","stroke");
      if(value===undefined)for(const key of ["x","y"])if(field(e,key)!==undefined){axis=key;value=field(e,key)}
    }
    else if(!Array.isArray(e))fail("rules","each one is [name, axis, value], and number "+(i+1)+" is not");
    // The axis first, as in ["x", 99, "Va"].
    else if(side(e[0])&&typeof e[2]==="string"&&typeof num(e[1])==="number")[axis,value,text,tone]=e;
    else{
      [text,axis,value,tone]=e;
      // Without an axis it is a height: [name, value].
      if(!side(axis)){tone=value;value=axis}
    }
    // Null is no rule. What is missing without a word may be a limit, so it is asked for.
    if(value==null&&(record(e)?Object.values(e):e).includes(null)){absent=true;return}
    text=title(text,"rules");value=num(value);
    if(!fin(value))fail("rules",quoted(text,i)+" needs a finite number, as in [name, \\"y\\", value]");
    tone=paint(tone);
    return tone?[text,side(axis)??"y",value,tone]:[text,side(axis)??"y",value];
  }).filter(Boolean);
  // {editable && setMark} is no handler where it is not editable.
  let [onMark,onDrag,onChange]=[handlers.onMark,handlers.onDrag,handlers.onChange].map(f=>f===null||f===false?undefined:f);
  for(const [key,f] of [["onMark",onMark],["onDrag",onDrag],["onChange",onChange]])if(f!==undefined&&typeof f!=="function")fail(key,"expected a function");

  const on=v=>v===true||v==="true"||v===1;
  const logs=v=>typeof v==="string"&&/^log/i.test(read(v).trim());
  const both=take("log"),way=typeof both==="string"?read(both).trim().toLowerCase():"";
  const logX=on(take("logX"))||logs(take("xScale"))||way==="x"||way==="xy"||way==="both";
  const logY=on(take("logY"))||logs(take("yScale"))||on(both)||way==="y"||way==="xy"||way==="both";

  const unit=(text,u)=>{u=title(u,"unit");return !u||text.endsWith(")")?text:text?text+" ("+u+")":u};
  const yUnit=take("yUnit","unit");
  const xTitle=cut(unit(title(take("x","xLabel","xTitle","xAxis"),"x"),take("xUnit")),120);
  const yTitle=cut(unit(title(take("y","yLabel","yTitle","yAxis"),"y"),yUnit),120);

  // Loose things with a name first are dots. Anything else under points is a line.
  let loose=take("points"),spots=take("dots","markers");
  if(spots===undefined&&Array.isArray(loose)&&(typeof loose[0]==="string"||Array.isArray(loose[0])&&typeof loose[0][0]==="string")){spots=loose;loose=undefined}
  const traced=take("lines","series")??loose,filled=take("areas","regions");
  const given=[traced,filled,spots].some(v=>v!==undefined);
  const lines=series(traced,"lines",1,${mostLines});
  const total=lines.reduce((n,[,points])=>n+points.length,0);
  if(total>${mostLinePoints})fail("lines","takes at most ${mostLinePoints} points in total, and this has "+total);
  const areas=series(filled,"areas",3,${mostAreas});
  const dots=dotted(spots);
  const rules=ruled(take("rules","limits"));
  // The gap finds a line or a rule by its whole name. Only what is drawn is cut, and two that differ stay two.
  const levels=[...lines.map(([text])=>text),...rules.map(([text,axis])=>axis==="y"?text:undefined)];
  const called=[...lines,...areas,...dots,...rules];
  cuts(called.map(([text])=>text),120).forEach((text,i)=>{called[i][0]=text});
  // Where the answer wants the numbers of an axis: a number, or one with the
  // words to write there. A number alone would say how many. The page knows that.
  const ticked=(v,prop)=>{
    if(v==null||typeof v==="number")return [];
    let all=rows(v,prop);
    if(all.length===2&&(all[0]==null||fin(num(all[0])))&&typeof all[1]==="string"&&!fin(num(all[1])))all=[all];
    all=all.filter(e=>e!=null&&e!==false).map((e,i)=>{
      let [at,text]=Array.isArray(e)?e:record(e)?[field(e,"value","at","x","y"),field(e,"name","label","text")]:[e];
      if(!fin(num(at))&&fin(num(text)))[at,text]=[text,at];
      at=num(at);
      if(at==null&&unset(e))return;
      if(!fin(at))fail(prop,"each one is a number or [number, text], and number "+(i+1)+" is not");
      return [at,cut(title(text,prop),24)];
    }).filter(Boolean).sort((a,b)=>a[0]-b[0]).filter(([at],i,list)=>!i||at!==list[i-1][0]);
    return all.length>${mostTicks}?all.filter((_,i)=>i%Math.ceil(all.length/${mostTicks})===0):all;
  };
  const xTicks=ticked(take("xTicks"),"xTicks"),yTicks=ticked(take("yTicks"),"yTicks");
  let handle=take("handle");
  if(handle!=null){
    const [x,y]=Array.isArray(handle)?[num(handle[0]),num(handle[1])]:record(handle)?[num(field(handle,"x")),num(field(handle,"y"))]:[];
    if(!fin(x)||!fin(y))fail("handle","needs two finite numbers, [x, y]");
    handle=[x,y];
  }
  const bare=!lines.length&&!areas.length&&!dots.length&&!handle;
  // Two points are a line someone meant to fill under. One is a region that has only begun, unless it is all there is.
  if(few&&!begun&&(bare||few[0]===2))fail(few[1],few[2]);
  if(bare){
    if(begun||given&&!slip)return null;
    fail("lines","there is nothing to draw: give lines, areas or dots");
  }

  // Every amount along each axis. A log axis has no place for zero or less.
  const xs=[],ys=[];
  const note=(x,y,who)=>{
    if(logX&&x<=0)fail("logX",who+" has the value "+x+", and a log axis has no place for zero or less");
    if(logY&&y<=0)fail("logY",who+" has the value "+y+", and a log axis has no place for zero or less");
    if(x!==undefined)xs.push(x);
    if(y!==undefined)ys.push(y);
  };
  for(const [list,what] of [[lines,"line "],[areas,"area "]])list.forEach(([text,pts],i)=>pts.forEach(([x,y])=>y===null||note(x,y,text?'"'+text+'"':what+(i+1))));
  dots.forEach(([text,x,y],i)=>note(x,y,text?'"'+text+'"':"dot "+(i+1)));
  rules.forEach(([text,axis,value],i)=>{const who=text?'"'+text+'"':"rule "+(i+1);if(axis==="x")note(value,undefined,who);else note(undefined,value,who)});
  if(handle)note(handle[0],handle[1],"the handle");
  for(const [at] of xTicks)note(at,undefined,"a tick");
  for(const [at] of yTicks)note(undefined,at,"a tick");

  // Round numbers for an axis: the smallest step that takes it to six of them
  // at most, a free end at one of them. The page finds the same step again.
  const stretch=(a,b,lowSet,highSet)=>{
    for(let k=Math.max(-323,Math.floor(Math.log10((b-a)/8)));;k++)for(const m of [1,2,2.5,5]){
      const s=m*Number("1e"+k);
      const from=lowSet?a:tidy(Math.floor(a/s+1e-9)*s),to=highSet?b:tidy(Math.ceil(b/s-1e-9)*s);
      if(Math.floor(to/s+1e-9)-Math.ceil(from/s-1e-9)<6)return [from,to];
    }
  };
  // An axis from its amounts: to round numbers, and to zero when that is near.
  // A limit the model gave stays as it is.
  const fit=(all,low,high,log)=>{
    let a=Infinity,b=-Infinity;
    for(const v of all){if(v<a)a=v;if(v>b)b=v}
    if(!all.length){a=log?1:0;b=log?10:1}
    let lowSet=fin(low)&&!(log&&low<=0),highSet=fin(high)&&!(log&&high<=0);
    if(lowSet&&highSet&&low>high)[low,high]=[high,low];
    if(lowSet&&highSet&&low===high)lowSet=highSet=false;
    if(lowSet)a=low;
    if(highSet)b=high;
    if(lowSet&&!highSet&&b<a)b=a;
    if(highSet&&!lowSet&&a>b)a=b;
    if(log){
      if(!lowSet)a=Number("1e"+Math.floor(Math.log10(a)+1e-9));
      if(!highSet)b=Number("1e"+Math.ceil(Math.log10(b)-1e-9));
      if(!(b>a)){if(highSet&&!lowSet)a=b/10;else b=a*10}
      return [a,b];
    }
    if(lowSet&&highSet)return [a,b];
    if(!(b-a>Math.max(Math.abs(a),Math.abs(b))*1e-9)){
      // One amount. It goes in the middle, between zero and twice as much.
      const size=Math.abs(a)||1;
      if(lowSet)b=a+size;else if(highSet)a=b-size;else if(a>0){b=2*a;a=0}else if(a<0){a=2*a;b=0}else b=1;
    }else{
      if(!lowSet&&a>0&&a<(b-a)/2)a=0;
      if(!highSet&&b<0&&-b<(b-a)/2)b=0;
    }
    return stretch(a,b,lowSet,highSet);
  };
  const pair=v=>Array.isArray(v)?v:[];
  const xRange=pair(take("xRange")),yRange=pair(take("yRange"));
  const [xMin,xMax]=fit(xs,num(take("xMin","minX")??xRange[0]),num(take("xMax","maxX")??xRange[1]),logX);
  const [yMin,yMax]=fit(ys,num(take("yMin","minY")??yRange[0]),num(take("yMax","maxY")??yRange[1]),logY);

  // The places a mark or a handle can take: the first, the last, how many
  // steps lie between, and how far one is where that is not even. On a log
  // axis they are a hundred equal ratios. Else they are whole numbers of the
  // step, and both ends besides, so that all of a line can be reached.
  const pace=(from,to,step,log,most)=>{
    const span=to-from;
    if(!(span>0))return [from,from,0,0];
    if(log)return [from,to,100,0];
    if(!(fin(step)&&step>0)){
      // A round hundredth of the way.
      const rough=span/100,power=Number("1e"+Math.floor(Math.log10(rough)));
      step=[5,2.5,2,1].find(m=>m*power<=rough*(1+1e-9))*power;
    }
    if(step>=span)return [from,to,1,0];
    // Where that is more steps than there can be, one goes over so many of them.
    for(let k=Math.max(1,Math.ceil(span/step/most));step*k<span;k=Math.ceil(k*(1+1/most))){
      const pace=step*k,low=Math.floor(from/pace+1e-9),high=Math.ceil(to/pace-1e-9);
      if(high-low>most)continue;
      if(high-low<1)break;
      if(Math.abs(low*pace-from)>pace*1e-9||Math.abs(high*pace-to)>pace*1e-9)return [from,to,high-low,pace];
      const first=tidy(low*pace),last=tidy(first+(high-low)*pace);
      // Ends a rounding error apart have no step between them.
      return last>first?[first,last,high-low,0]:[from,to,1,0];
    }
    return [from,to,1,0];
  };
  const place=([from,to,count,step],n,log)=>{
    n=Math.round(n);
    if(!(n>0)||count<1)return from;
    if(n>=count)return to;
    if(step)return Math.min(to,Math.max(from,tidy((Math.floor(from/step+1e-9)+n)*step)));
    return log?Number((from*(to/from)**(n/count)).toPrecision(4)):tidy(from+(to-from)*n/count);
  };
  const step=num(take("step")),stepX=num(take("stepX")),stepY=num(take("stepY"));
  const within=(v,low,high)=>Math.min(high,Math.max(low,v));

  // A plot with a handle and one handler for it means the handle.
  if(onChange!==undefined){if(handle&&onDrag===undefined)onDrag=onChange;else if(!handle&&onMark===undefined)onMark=onChange}
  if(!handle)onDrag=undefined;
  const span=take("gap");
  let mark=num(take("mark")),slide,across,up;
  if(onMark){
    // Along the lines, where there is something to read.
    let from=xMin,to=xMax;
    if(lines.length){
      from=Infinity;to=-Infinity;
      // One that goes straight up has nothing to slide along.
      const level=lines.filter(([,pts])=>pts.length<2||pts.some(([x])=>x!==pts[0][0]));
      for(const [,pts] of level.length?level:lines)for(const [x] of pts){if(x<from)from=x;if(x>to)to=x}
      from=within(from,xMin,xMax);to=within(to,xMin,xMax);
    }
    slide=pace(from,to,step,logX,${plotSlides});
    // One that is not anywhere yet starts at the first place, so that there is something to take hold of.
    mark=fin(mark)?within(mark,slide[0],slide[1]):slide[0];
  }else if(!fin(mark)||mark<xMin||mark>xMax)mark=undefined;
  if(handle){
    handle=[within(handle[0],xMin,xMax),within(handle[1],yMin,yMax)];
    if(onDrag){across=pace(xMin,xMax,stepX??step,logX,${plotSteps});up=pace(yMin,yMax,stepY??step,logY,${plotSteps})}
  }
  // Two lines, or a line and a rule across, by name: the bracket at the mark goes from one to the other.
  // Until there is a mark, and both of the two, there is none.
  let gap;
  if(span!=null&&span!==false&&mark!==undefined)bracket:{
    let e=span;
    if(Array.isArray(e)&&e.length===1&&typeof e[0]!=="string")e=e[0];
    const [from,to,said]=Array.isArray(e)?e:record(e)?[field(e,"from"),field(e,"to"),field(e,"name","label","text")]:[];
    if((from==null||to==null)&&unset(e))break bracket;
    if(from==null||to==null||Array.isArray(from)||record(from))fail("gap","needs the names of two lines, as in [from, to, name]");
    const same=text=>text.replace(/\\s+/g," ").toLowerCase();
    const [a,b]=[from,to].map(v=>{
      const text=title(v,"gap");
      let i=levels.indexOf(text);
      if(i<0)i=levels.findIndex(one=>one!==undefined&&same(one)===same(text));
      if(i<0&&text&&absent)return;
      if(i<0||!text)fail("gap",(text?quoted(text):"a line without a name")+" is not the name of a line or of a rule across the plot");
      return i;
    });
    if(a===undefined||b===undefined)break bracket;
    if(a===b)fail("gap","needs two lines, and has one twice");
    gap=[a,b,cut(title(said,"gap"),120)];
  }
  const off=on(take("disabled"));
  const text=cut(title(take("label","title"),"label"),120);
  const label=text||cut(yTitle&&xTitle?yTitle+" against "+xTitle:yTitle||(lines[0]||areas[0]||dots[0]||[])[0]||"Plot",120);

  for(const key of Object.keys(rest))delete rest[key];
  rest.label=label;
  if(xTitle)rest.xTitle=xTitle;
  if(yTitle)rest.yTitle=yTitle;
  if(lines.length)rest.lines=lines;
  if(areas.length)rest.areas=areas;
  if(dots.length)rest.dots=dots;
  if(rules.length)rest.rules=rules;
  if(handle)rest.handle=handle;
  if(mark!==undefined)rest.mark=mark;
  if(gap)rest.gap=gap;
  rest.xMin=xMin;rest.xMax=xMax;rest.yMin=yMin;rest.yMax=yMax;
  // One past an end that the answer gave has no place.
  const written=(all,low,high)=>all.filter(([at])=>at>=low&&at<=high).map(([at,text])=>text?[at,text]:at);
  const under=written(xTicks,xMin,xMax),beside=written(yTicks,yMin,yMax);
  if(under.length)rest.xTicks=under;
  if(beside.length)rest.yTicks=beside;
  if(logX)rest.logX=true;
  if(logY)rest.logY=true;
  if(slide){rest.scrub=true;rest.slide=slide[3]?slide:slide.slice(0,3)}
  if(across){rest.drag=true;rest.grid=[...across.slice(0,3),...up.slice(0,3),...(across[3]||up[3]?[across[3],up[3]]:[])]}
  if(off)rest.disabled=true;
  if(!slide&&!across)return;
  return (at,value)=>{
    value=Math.round(value);
    if(at===1&&across)return onDrag(place(across,value%${plotBase},logX),place(up,Math.floor(value/${plotBase}),logY));
    if(at===0&&slide)return onMark(place(slide,value,logX));
  };
}`)();
