import * as z from 'zod';
import type { NumberlineItem } from '../view/numberline.js';
import { guestHabits } from './habits.js';

export const numberlineAttributes = [
  'label', 'title', 'caption', 'unit', 'min', 'max', 'step',
  'ticks', 'points', 'marks', 'interval', 'mark', 'value', 'onMark', 'onChange',
];
const maxPosition = 1e12;
const position = z.number().min(-maxPosition).max(maxPosition);
export const numberlineFields = {
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(24).optional(),
  min: position,
  max: position,
  ticks: z.array(z.tuple([position, z.string().max(60)])).min(1).max(12).optional(),
  interval: z.tuple([position, position, z.enum(['[]', '[)', '(]', '()'])]).optional(),
  mark: position.optional(),
  step: z.number().positive().optional(),
  scrub: z.literal(true).optional(),
};

export function checkNumberline(p: NumberlineItem) {
  const { min, max, mark, interval, step } = p;
  const outside = (x: number) => x < min || x > max;
  if (max <= min) return 'numberline: max must exceed min';
  if (p.ticks?.some(([x]) => outside(x)) || (mark !== undefined && outside(mark)))
    return 'numberline: ticks and mark must lie between min and max';
  if (interval) {
    const [lo, hi, ends] = interval;
    if (lo < min || hi > max || lo > hi || (lo === hi && ends !== '[]'))
      return 'numberline: expected a nonempty interval within the axis';
  }
  if (p.scrub && (mark === undefined || step === undefined)) return 'numberline: a moving point needs mark and step';
  if (step !== undefined && ((max - min) / step > 1e5 + 1e-9 || (max - min) / step < 1 - 1e-9))
    return 'numberline: choose a step giving 1 to 100000 divisions';
  if (step !== undefined && step < max - min && step < Math.max(Math.abs(min), Math.abs(max)) * Number.EPSILON)
    return 'numberline: step is too small to distinguish adjacent positions';
  return undefined;
}

// The wire carries an integer step just as for a timeline. The last stop is
// always max, even if the final gap is shorter than the rest.
export const numberlineGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  const amount=v=>{
    if(!plain(v)||!String(v).trim()||!Number.isFinite(Number(read(v))))throw Error("numberline: expected a finite position");
    return Number(v);
  };
  title();
  if(!rest.label)rest.label="Number line";
  const unit=take("unit");
  if(plain(unit)&&String(unit).trim())rest.unit=cut(String(unit).trim(),24);
  let min=amount(rest.min??0),max=amount(rest.max??1);
  if(max<=min)throw Error("numberline: max must exceed min");
  const ticks=take("ticks","points","marks");
  if(ticks!=null&&ticks!==false){
    const items=list(ticks,"ticks").filter(t=>t!=null&&t!==false);
    if(items.length>12)throw Error("numberline: name up to 12 positions");
    if(items.length)rest.ticks=items.map(t=>{
      if(!Array.isArray(t))return [amount(t),""];
      const [x,name]=typeof t[1]==="number"&&typeof t[0]==="string"&&!Number.isFinite(Number(t[0]))?[t[1],t[0]]:t;
      return [amount(x),plain(name)?cut(String(name).trim(),60):""];
    });
  }
  const interval=take("interval");
  if(interval!=null&&interval!==false){
    const [a,b,ends="[]"]=list(interval,"interval");
    const lo=amount(a),hi=amount(b);
    if(lo>hi||(lo===hi&&ends!=="[]")||!["[]","[)","(]","()"].includes(ends))
      throw Error("numberline: expected a nonempty interval within the axis, like interval={[-1,2]}");
    rest.interval=[lo,hi,ends];
  }
  const move=handlers.onMark??handlers.onChange;
  const mark=take("mark","value");
  if(mark!=null&&mark!==false)rest.mark=amount(mark);
  // A comparison can pass the original whole. Show the entire extent,
  // keeping the actual mark and the positions of all the named points.
  const positions=(rest.ticks??[]).map(t=>t[0]);
  if(rest.interval)positions.push(rest.interval[0],rest.interval[1]);
  if(rest.mark!==undefined)positions.push(rest.mark);
  rest.min=min=Math.min(min,...positions);
  rest.max=max=Math.max(max,...positions);
  const step=take("step");
  if(min<-${maxPosition}||max>${maxPosition}){
    // A static axis can use a larger display unit. Never change the units
    // of a callback, truncate a unit or merge distinct points by rounding.
    const scaled=x=>x/1e12;
    const label="×10¹² "+rest.unit;
    const points=[0,min,max,...positions];
    if(!rest.unit||label.length>24||typeof move==="function"||step!=null||
        scaled(min)<-${maxPosition}||scaled(max)>${maxPosition}||
        new Set(points).size!==new Set(points.map(scaled)).size)
      throw Error("numberline: rescale positions to fit between -1e12 and 1e12. Convert every position and update the unit.");
    rest.min=scaled(min);
    rest.max=scaled(max);
    if(rest.ticks)rest.ticks=rest.ticks.map(([x,name])=>{
      const numeric=name.replace(/^−/,"-");
      return [scaled(x), numeric===String(x)||numeric===x+" "+rest.unit?"":name];
    });
    rest.unit=label;
    if(rest.interval){
      const [lo,hi,ends]=rest.interval;
      rest.interval=[scaled(lo),scaled(hi),ends];
    }
    if(rest.mark!==undefined)rest.mark=scaled(rest.mark);
    return;
  }
  if(step!=null)rest.step=Math.min(max-min,amount(step));
  if(typeof move!=="function")return;
  const resolution=Math.max(Math.abs(min),Math.abs(max))*Number.EPSILON;
  let pace=rest.step??Math.min(max-min,Math.max((max-min)/100,resolution,Number.MIN_VALUE));
  if(!(pace>0))throw Error("numberline: step must be positive");
  if(rest.mark===undefined)rest.mark=min;
  rest.scrub=true;
  let count=Math.ceil((max-min)/pace-1e-9);
  // Subtracting nearby large bounds can make an exact endpoint look like
  // one more step. Keep just one stop there so ArrowLeft can leave it.
  if(count>1&&min+(count-1)*pace===max){
    count--;
    pace=(max-min)/count;
  }
  rest.step=pace;
  return n=>{
    if(n<=0)return move(min);
    if(n>=count)return move(max);
    const delta=n*pace,value=min+delta;
    const noise=Math.min(pace*1e-9,(Math.abs(min)+delta)*Number.EPSILON);
    const rounded=Math.abs(value)<=noise?0:Number(value.toPrecision(12));
    return move(Math.abs(value-rounded)<=noise?rounded:value);
  };
}`)();
