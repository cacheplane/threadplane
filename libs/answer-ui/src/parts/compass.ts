import * as z from 'zod';
import type { CompassItem } from '../view/compass.js';
import { turnSteps } from '../view/codes.js';
import { guestHabits, paint } from './habits.js';

// The language side of `compass`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one.

/** The most needles, sectors, winds and runways on one rose. */
export const compassMost = { needles: 6, sectors: 6, winds: 4, strips: 3 } as const;

/** Every prop a model may write. The first of each line is its name, the others are habits. */
export const compassAttributes: readonly string[] = [
  'label', 'title', 'caption', 'name',
  'needles', 'needle', 'arrows', 'pointers', 'bearings', 'hands',
  // One needle each, by the name of what it shows.
  'value', 'course', 'heading', 'track', 'bearing', 'radial',
  'gap', 'angle', 'between', 'difference',
  'sectors', 'sector', 'wedges', 'zones', 'arcs', 'ranges',
  'winds', 'wind',
  'strips', 'strip', 'runways', 'runway',
  'parts', 'components', 'split', 'resolve',
  'limit', 'crosswindLimit', 'maxCrosswind', 'max',
  'mark', 'marked', 'best', 'highlight',
  'up', 'top', 'headingUp', 'trackUp', 'north',
  'step',
  'unit', 'units',
  'disabled',
  'onChange',
];

const bearing = z.number().min(0).lt(360);
const speed = z.number().min(-1e6).max(1e6);

/** The fields of a compass item. Spread them into a strict object beside `tag` and `depth`. */
export const compassFields = {
  label: z.string().trim().min(1).max(120),
  up: bearing,
  needles: z
    .array(z.tuple([bearing, z.string().trim().min(1).max(100), paint, z.enum(['solid', 'dash', 'ghost'])]))
    .min(1)
    .max(compassMost.needles)
    .optional(),
  gap: z.literal(true).optional(),
  sectors: z
    .array(z.tuple([bearing, z.number().gt(0).max(720), z.string().max(60), z.union([paint, z.literal('')])]))
    .min(1)
    .max(compassMost.sectors)
    .optional(),
  winds: z.array(z.tuple([bearing, z.string().trim().min(1).max(80)])).min(1).max(compassMost.winds).optional(),
  strips: z
    .array(z.tuple([bearing, z.string().regex(/^\d{1,2}[LCR]?$/), z.string().regex(/^\d{2}[LCR]?$/)]))
    .min(1)
    .max(compassMost.strips)
    .optional(),
  parts: z
    .array(z.tuple([z.string().regex(/^\d{1,2}[LCR]?$/), speed, speed]))
    .min(2)
    .max(2 * compassMost.strips)
    .optional(),
  unit: z.string().trim().min(1).max(16).optional(),
  limit: z.number().min(0).max(1e6).optional(),
  mark: z.int().min(0).max(2 * compassMost.strips - 1).optional(),
  change: z.literal(true).optional(),
  step: z.number().min(0.1).max(180).optional(),
  disabled: z.literal(true).optional(),
};

/** What stops a compass from being drawn, or nothing. Its fields have passed `compassFields`. */
export function checkCompass(p: CompassItem): string | undefined {
  const { needles = [], sectors = [], strips = [] } = p;
  if (p.gap && needles.length < 2) return 'compass gap: the angle is between the first two needles';
  if (sectors.some(([from, to]) => !(to > from && to <= from + 360)))
    return 'compass sectors: a sector runs clockwise from its start, one turn at most';
  const ends = strips.flatMap(([, name, other]) => [name, other]);
  if (p.parts && (!p.winds || p.parts.length !== ends.length || p.parts.some(([end], i) => end !== ends[i])))
    return 'compass parts: a wind has its two parts at each end of every runway, in their order';
  if (!p.parts && (p.unit !== undefined || p.limit !== undefined)) return 'compass limit: only the parts of a wind have a unit and a limit';
  if (p.mark !== undefined && p.mark >= ends.length) return 'compass mark: it is the place of one end of a runway';
  if (p.change && (!needles.length || p.step === undefined)) return 'compass onChange: a needle to turn needs its bearing and its step';
  if (!p.change && p.step !== undefined) return 'compass step: only a needle to turn has steps';
  return undefined;
}

/**
 * A step a person may turn the first needle to. The needle travels as the
 * number of its step from north, and the steps stop short of north again.
 */
export function acceptsCompassTurn(p: CompassItem, n: number): boolean {
  if (!p.change || p.step === undefined || p.disabled) return false;
  return Number.isInteger(n) && n >= 0 && n < turnSteps(p.step);
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls with the step a person turned the first needle to, alone or after a
 * position as a chart code has it. The answer gets the bearing of that step.
 * It uses the guest's `color` and `read`.
 */
export const compassGuest = `(rest,children,handlers)=>{${guestHabits}
  const fail=(prop,why)=>{throw Error("compass "+prop+": "+why)};
  const text=(v,most)=>plain(v)?String(read(v)).replace(/\\s+/g," ").trim().slice(0,most):"";
  const said=v=>plain(v)?JSON.stringify(String(v).slice(0,40)):"that";
  const on=v=>v!=null&&v!==false&&v!==0&&v!==""&&v!=="false"&&v!=="none";
  // A bearing is degrees, also in a text such as "185°", or a point of the compass.
  const points=new Map(["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"].map((name,i)=>[name,i*22.5]));
  [["NORTH",0],["EAST",90],["SOUTH",180],["WEST",270]].forEach(([name,at])=>points.set(name,at));
  const numeric=v=>typeof v==="number"||typeof v==="string"&&/^\\s*-?(\\d+\\.?\\d*|\\.\\d+)\\s*°?\\s*$/.test(read(v));
  const pointed=v=>typeof v==="string"?points.get(read(v).trim().toUpperCase()):undefined;
  const turned=v=>numeric(v)||pointed(v)!==undefined;
  const raw=v=>{const at=pointed(v);return at!==undefined?at:numeric(v)?parseFloat(v):NaN};
  const deg=(v,prop)=>{
    const n=raw(v);
    if(!Number.isFinite(n)||Math.abs(n)>1e6)fail(prop,said(v)+" is not a bearing. Write degrees clockwise from north, such as 185");
    return Math.round((((n%360)+360)%360)*1000)%360000/1000;
  };
  const three=n=>String(Math.round(n)%360||360).padStart(3,"0")+"\\u00b0";
  const tones=new Map(Object.entries({success:"good",ok:"good",positive:"good",green:"good",warning:"warn",caution:"warn",amber:"warn",yellow:"warn",orange:"warn",danger:"bad",error:"bad",negative:"bad",red:"bad",critical:"bad",note:"info",blue:"info",neutral:"info",white:"paper",black:"ink",gray:"muted",grey:"muted",accent:"signal",primary:"signal",magenta:"signal"}));
  // A paint by any of its names, or nothing for a word that is none.
  const paint=v=>{
    if(typeof v!=="string")return;
    const name=read(v).trim().toLowerCase();
    const p=color(tones.get(name)??name);
    return ["ink","muted","signal","tint","paper","good","warn","bad","info"].includes(p)||/^#[0-9a-f]{6}$/.test(p)?p:undefined;
  };
  const styles=new Map(Object.entries({solid:"solid",line:"solid",dash:"dash",dashed:"dash",dotted:"dash",ghost:"ghost",faint:"ghost",faded:"ghost",dim:"ghost"}));
  const style=v=>typeof v==="string"?styles.get(read(v).trim().toLowerCase()):undefined;
  // The entries of a prop: a list of them, or one alone.
  const rows=(v,alone)=>{
    if(v==null||v===false)return [];
    if(!Array.isArray(v))return [v];
    // {windy && [240, 18]} is nothing where it is not windy.
    const all=v.filter(e=>e!=null&&e!==false&&e!==true);
    return all.some(e=>Array.isArray(e)||record(e))||!alone(all)?all:[all];
  };
  // What a tuple holds after its numbers: a name, then a color or a style. One word alone is a color if it names one.
  const worded=(words,kinds)=>{
    const out={};
    words.forEach((v,i)=>{
      const kind=i||words.length===1?kinds.find(([,is])=>is(v)!==undefined):undefined;
      if(kind&&out[kind[0]]===undefined)out[kind[0]]=kind[1](v);
      else if(out.label===undefined)out.label=v;
    });
    return out;
  };

  const needleOf=e=>{
    let at,more={};
    if(record(e)){
      at=field(e,"bearing","at","heading","course","value","degrees","deg","angle");
      more={label:field(e,"label","name","text","title"),paint:paint(field(e,"paint","color","tone","stroke")),style:style(field(e,"style","line"))};
    }else{
      const all=Array.isArray(e)?e:[e];
      // The bearing is the first number. A point of the compass counts where there is no number.
      let found=all.findIndex(numeric);
      if(found<0)found=all.findIndex(turned);
      at=all[found];
      more=worded(all.filter((v,i)=>i!==found&&typeof v==="string"),[["paint",paint],["style",style]]);
    }
    if(at==null)fail("needles","a needle is [bearing, label], such as [185, \\"Course 185\\u00b0\\"]");
    const bearing=deg(at,"needles");
    // A name without a number gets the bearing after it.
    let words=text(more.label,80);
    if(!/\\d/.test(words))words=(words?words+" ":"")+three(bearing);
    // A needle in the color of the page could not be seen.
    const p=more.paint==="paper"||more.paint==="tint"?"muted":more.paint;
    return [bearing,words,p??"ink",more.style??"solid"];
  };
  const needles=rows(take("needles","needle","arrows","pointers","bearings","hands"),v=>!v.every(turned)).map(needleOf);
  // One needle each, for a bearing written as a prop of its own.
  for(const key of ["value","course","heading","track","bearing","radial"]){
    const v=take(key);
    if(v==null)continue;
    const name=key==="value"?"":key[0].toUpperCase()+key.slice(1);
    if(!name||!needles.some(n=>n[1].toLowerCase().includes(key)))needles.push(needleOf([v,name]));
  }
  const turn=handlers.onChange;
  if(turn!==undefined&&typeof turn!=="function")fail("onChange","expected a function, such as onChange={(degrees) => setCourse(degrees)}");
  if(turn&&!needles.length)needles.push(needleOf([0]));
  if(needles.length>${compassMost.needles})fail("needles","at most ${compassMost.needles} needles fit on one rose, not "+needles.length);

  const sectors=rows(take("sectors","sector","wedges","zones","arcs","ranges"),()=>true).map(e=>{
    let from,to,more={};
    if(record(e)){
      from=field(e,"from","start");to=field(e,"to","end");
      more={label:field(e,"label","name","text","title"),paint:paint(field(e,"paint","color","tone","fill"))};
    }else{
      const all=Array.isArray(e)?e:[];
      const ends=all.filter(turned);
      [from,to]=ends;
      more=worded(all.filter(v=>typeof v==="string"&&!ends.slice(0,2).includes(v)),[["paint",paint]]);
    }
    if(from==null||to==null)fail("sectors","a sector is [from, to, label], such as [0, 179, \\"Eastbound\\"]");
    const start=deg(from,"sectors");
    let span=deg(to,"sectors")-start;
    if(span<0)span+=360;
    // From 0 to 360 is all the way round. From 90 to 90 is nothing.
    if(span===0){
      if(raw(to)===raw(from))fail("sectors","a sector from "+three(start)+" to "+three(start)+" has no width. Write [from, to, label] with to clockwise of from");
      span=360;
    }
    return [start,start+span,text(more.label,60),more.paint??""];
  });
  if(sectors.length>${compassMost.sectors})fail("sectors","at most ${compassMost.sectors} sectors fit on one rose, not "+sectors.length);

  const given=take("unit","units");
  const unit=given==null?"kt":text(given,16);
  // Where the first wind blows from and how fast, for its parts along each runway and across it.
  let blows;
  // [240, 18] is one wind. ["24018KT", "30015KT"] is two.
  const winds=rows(take("winds","wind"),v=>turned(v[0])).map((e,i)=>{
    let from,speed,label;
    if(record(e)){from=field(e,"from","bearing","direction","dir","at");speed=field(e,"speed","knots","kt");label=field(e,"label","name","text")}
    else if(typeof e==="string"&&!turned(e)){
      // "240 at 18", or as a report writes it: "24018KT".
      const m=/^\\s*(\\d{3})\\s*(?:\\u00b0|\\/|@|at|\\s)*\\s*(\\d{1,3})(?:G\\d{2,3})?\\s*(?:kts?|knots)?\\s*$/i.exec(read(e));
      if(!m)fail("winds",said(e)+" is not a wind. Write [from, speed], such as [240, 18]");
      [,from,speed]=m;
    }else{
      const all=Array.isArray(e)?e:[e];
      const at=all.findIndex(turned);
      from=all[at];
      speed=all.find((v,i)=>i>at&&numeric(v));
      label=all.find((v,i)=>i>at&&typeof v==="string"&&!numeric(v));
    }
    if(from==null)fail("winds","a wind is [from, speed], such as [240, 18]");
    const bearing=deg(from,"winds");
    let words=three(bearing);
    if(!i)blows=[bearing];
    if(speed!=null){
      const fast=numeric(speed)?parseFloat(speed):NaN;
      if(!(fast>=0&&fast<=1e6))fail("winds","a speed of "+said(speed)+" cannot be drawn. Write [from, speed] with a speed of 0 or more");
      if(!i)blows[1]=fast;
      words+=" at "+Math.round(fast*10)/10+(unit&&" "+unit);
    }
    // A name without a number gets the bearing and the speed after it.
    const name=text(label,60);
    if(name)words=/\\d/.test(name)?name:name+" "+words;
    return [bearing,words];
  });
  if(winds.length>${compassMost.winds})fail("winds","at most ${compassMost.winds} winds fit on one rose, not "+winds.length);

  // The number of a runway is its heading in tens of degrees, and 36 for north.
  const tens=h=>Math.round(h/10)%36||36;
  const other=n=>(n+17)%36+1;
  const two=n=>String(n).padStart(2,"0");
  const strips=rows(take("strips","strip","runways","runway"),v=>v.length===1||v.length===2&&typeof v[0]==="number"&&typeof v[1]==="string").map(e=>{
    let heading,label;
    if(record(e)){heading=field(e,"heading","bearing","direction","at");label=field(e,"label","name","number","runway","text")}
    else{
      const all=Array.isArray(e)?e:[e];
      // A number is a heading. A text alone is the name of a runway where it reads as one.
      if(all.length>1||typeof all[0]==="number")[heading,label]=all;
      else label=all[0];
    }
    const m=/^\\s*(?:runway|rwy|rw)?\\s*(\\d{1,2})\\s*([LCR])?\\s*$/i.exec(plain(label)?String(read(label)):"");
    if(heading==null&&!m){
      if(!turned(label))fail("strips","a runway is [heading, name], such as [270, \\"27\\"]");
      heading=label;
    }
    let at=heading==null?Number(m[1])%36*10:deg(heading,"strips");
    if(!m)return [at,two(tens(at)),two(other(tens(at)))];
    const n=Number(m[1]);
    if(n<1||n>36)fail("strips","there is no runway "+m[1]+". Runways are numbered 01 to 36");
    // How many tens of degrees a number is from the heading. The name may be that of the other end.
    const off=k=>{const d=Math.abs(k-tens(at))%36;return Math.min(d,36-d)};
    if(off(n)>3){
      if(off(other(n))>3)fail("strips","runway "+m[1]+" does not lie on "+three(at)+". Write [heading, name] with the heading of that runway, such as ["+n%36*10+", \\""+m[1]+"\\"]");
      at=(at+180)%360;
    }
    const side=(m[2]??"").toUpperCase();
    return [at,(m[1].length>1?two(n):String(n))+side,two(other(n))+({L:"R",R:"L"}[side]??side)];
  });
  if(strips.length>${compassMost.strips})fail("strips","at most ${compassMost.strips} runways fit on one rose, not "+strips.length);

  // The ends of the runways, each with the way one lands there: 27 and then 09 for the first.
  const ends=strips.flatMap(([at,name,other])=>[[name,at],[other,at+180]]);
  // To a tenth, a half away from zero.
  const tenth=v=>Math.sign(v)*Math.round(Math.abs(v)*10+1e-9)/10||0;
  // The part of the first wind against someone who lands there, below zero from behind, and the part from the right, below zero from the left.
  const split=([name,at])=>{const off=(blows[0]-at)*Math.PI/180;return [name,tenth(blows[1]*Math.cos(off)),tenth(blows[1]*Math.sin(off))]};
  let limit=take("limit","crosswindLimit","maxCrosswind","max");
  if(!on(limit)&&limit!==0)limit=undefined;
  else{
    const [,far,its]=numeric(limit)?[0,limit]:/^\\s*([\\d.]+)\\s*([a-z/]+)\\s*$/i.exec(plain(limit)?read(limit):"")??[];
    const most=parseFloat(far);
    if(!(most>=0&&most<=1e6))fail("limit",said(limit)+" is not a speed. Write the most crosswind as a number, such as 12");
    // 12 kt is no limit for a wind in m/s: an end over it would be signed as within.
    const plainly=u=>u.toLowerCase().replace(/^(kts|knots?)$/,"kt").replace(/^mps$/,"m/s").replace(/^(kmh|kph)$/,"km/h");
    if(its&&unit&&plainly(its)!==plainly(unit))fail("limit",said(limit)+" is not in "+unit+", the unit of the wind. Write the most crosswind as a number in "+unit);
    limit=most;
  }
  const wanted=on(take("parts","components","split","resolve"))||limit!==undefined;
  if(wanted&&winds.length&&strips.length&&blows[1]===undefined)fail("parts","a wind without a speed has no parts. Write [from, speed], such as [240, 18]");
  const parts=wanted&&strips.length&&blows?ends.map(split):undefined;
  // One end to point out, by its number or as the one that lands most into the wind.
  const pick=take("mark","marked","best","highlight");
  let mark=-1;
  if(on(pick)&&ends.length){
    if(pick===true||/^\\s*(best|true)\\s*$/i.test(read(pick))){
      // A wind that says no speed still says from where.
      if(blows&&blows[1]!==0)ends.forEach((end,i)=>{const into=e=>Math.cos((blows[0]-e[1])*Math.PI/180);if(mark<0||into(end)>into(ends[mark])+1e-9)mark=i});
    }else{
      const m=/^\\s*(?:runway|rwy|rw)?\\s*(\\d{1,3})\\s*([LCR])?\\s*$/i.exec(plain(pick)?String(read(pick)):"");
      const n=m?Number(m[1])>36?tens(Number(m[1])):Number(m[1]):0;
      const side=(m?.[2]??"").toUpperCase();
      mark=ends.findIndex(([name])=>parseInt(name,10)===n&&(!side||name.endsWith(side)));
      if(mark<0)fail("mark","there is no runway "+said(pick)+" on this rose. Write one of "+ends.map(([name])=>name).join(", "));
    }
  }

  // What is at the top: a bearing, or the needle of that name. North can also be put somewhere.
  let up=take("up","top","headingUp","trackUp");
  const north=take("north");
  if(typeof up==="string"&&!turned(up)){
    const name=read(up).trim().toLowerCase();
    up=(needles.find(n=>name&&n[1].toLowerCase().startsWith(name))??[0])[0];
  }else if(up===true)up=(needles[0]??[0])[0];
  else if(on(up)||up===0)up=deg(up,"up");
  else up=turned(north)?(360-deg(north,"north"))%360:0;

  const gap=on(take("gap","angle","between","difference"))&&needles.length>1;
  let step=Number(read(take("step")??1));
  step=step>0?Math.round(Math.min(180,Math.max(0.1,step))*1000)/1000:1;
  const off=on(take("disabled"));
  const label=text(take("label","title","caption","name"),120)||(needles[0]?needles[0][1].replace(/[\\s,:]*\\d+\\u00b0?$/,""):"")||"Compass";

  for(const key of Object.keys(rest))delete rest[key];
  rest.label=label;
  rest.up=up;
  if(needles.length)rest.needles=needles;
  if(gap)rest.gap=true;
  if(sectors.length)rest.sectors=sectors;
  if(winds.length)rest.winds=winds;
  if(strips.length)rest.strips=strips;
  if(parts){rest.parts=parts;if(unit)rest.unit=unit;if(limit!==undefined)rest.limit=limit}
  if(mark>=0)rest.mark=mark;
  if(off)rest.disabled=true;
  if(!turn)return;
  rest.change=true;
  rest.step=step;
  // The needle travels as the number of its step from north. The answer gets
  // the bearing of that step, from 0 up to 360.
  const count=Math.ceil(360/step-1e-9);
  return (a,b)=>{
    const n=Number(b===undefined?a:b);
    if(Number.isInteger(n)&&n>=0&&n<count)return turn(Number((n*step).toFixed(3)));
  };
}`;
