import * as z from 'zod';
import type { CompassItem } from '../view/compass.js';
import { turnSteps } from '../view/codes.js';
import { guestHabits, guestRunways, paint } from './habits.js';
import { guestWinds } from './winds.js';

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
const end = z.string().regex(/^\d{1,2}[LCR]?$/);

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
  winds: z.array(z.tuple([bearing, z.string().trim().min(1).max(120)])).min(1).max(compassMost.winds).optional(),
  windNote: z.string().trim().min(1).max(600).optional(),
  strips: z
    .array(z.tuple([bearing, z.string().regex(/^\d{1,2}[LCR]?$/), z.string().regex(/^\d{2}[LCR]?$/)]))
    .min(1)
    .max(compassMost.strips)
    .optional(),
  parts: z
    .array(z.union([z.tuple([end, speed, speed]), z.tuple([end, speed, speed, speed])]))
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
  if (p.parts && ((!p.winds && !p.windNote) || p.parts.length !== ends.length || p.parts.some(([end], i) => end !== ends[i])))
    return 'compass parts: a wind has its two parts at each end of every runway, in their order';
  // An end is signed by the gust, so that is never the weaker of the two or from the other side.
  if (p.parts?.some(([, , cross, gust = cross]) => Math.abs(gust) < Math.abs(cross) || gust * cross < 0))
    return 'compass parts: a gust is no less than the wind it is a gust of, and from the same side';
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
export const compassGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}${guestRunways}${guestWinds}
  const fail=(prop,why)=>{throw Error("compass "+prop+": "+why)};
  const cut=(v,most)=>v.length>most?v.slice(0,most-1).replace(/[\\ud800-\\udbff]$/,"").trim()+"\\u2026":v;
  const text=(v,most)=>plain(v)?cut(String(read(v)).replace(/\\s+/g," ").trim(),most):"";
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
  // Whether an entry has a place in it for something that is not there yet, as in [picked, "Track"].
  const unset=e=>(Array.isArray(e)?e:record(e)?Object.values(e):[]).some(v=>v==null);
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

  const needleOf=(e,i)=>{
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
    // One without a bearing yet is left out, unless it is the one to turn: the next would turn in its place.
    if(at==null&&unset(e)&&(i||!handlers.onChange))return;
    if(at==null)fail("needles","a needle is [bearing, label], such as [185, \\"Course 185\\u00b0\\"]");
    const bearing=deg(at,"needles");
    // A name without a number gets the bearing after it.
    let words=text(more.label,80);
    if(!/\\d/.test(words))words=(words?words+" ":"")+three(bearing);
    // A needle in the color of the page could not be seen.
    const p=more.paint==="paper"||more.paint==="tint"?"muted":more.paint;
    return [bearing,words,p??"ink",more.style??"solid"];
  };
  const written=rows(take("needles","needle","arrows","pointers","bearings","hands"),v=>!v.every(turned)).map(needleOf);
  const needles=written.filter(Boolean);
  // One needle each, for a bearing written as a prop of its own.
  for(const key of ["value","course","heading","track","bearing","radial"]){
    const v=take(key);
    if(v==null)continue;
    const name=key==="value"?"":key[0].toUpperCase()+key.slice(1);
    if(!name||!needles.some(n=>n[1].toLowerCase().includes(key)))needles.push(needleOf([v,name]));
  }
  // {editable && setCourse} is no handler where it is not editable.
  const turn=handlers.onChange===null||handlers.onChange===false?undefined:handlers.onChange;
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
    // Null is no sector. What is missing without a word may be a limit, so it is asked for.
    if((from==null||to==null)&&(Array.isArray(e)?e.includes(null):from===null||to===null))return;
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
  }).filter(Boolean);
  if(sectors.length>${compassMost.sectors})fail("sectors","at most ${compassMost.sectors} sectors fit on one rose, not "+sectors.length);

  const given=take("unit","units");
  const unit=given==null?"kt":text(given,16);
  // A gust as people write it: 15G25, G25, gusting 25, gusts to 25 kt, 25 kt gusts.
  const gustIn=v=>typeof v==="string"
    ?(/(?:^|[\\s\\d,(/])g(?:ust(?:s|ing)?)?:?(?:\\s+up)?(?:\\s+(?:to|of))?\\s*(\\d{1,3}(?:\\.\\d+)?)(?!\\d)/i.exec(read(v))??/(\\d{1,3}(?:\\.\\d+)?)\\s*(?:kts?|knots)?\\s*gusts?\\b/i.exec(read(v)))?.[1]
    :undefined;
  // A speed and its gust in one text, such as "15G25" or "15 kt, gusts 25 kt".
  const paced=v=>{
    const m=typeof v==="string"?/^\\s*(\\d{1,3}(?:\\.\\d+)?)\\s*(?:kts?|knots)?\\s*,?\\s*(g.*)$/i.exec(read(v)):null;
    return m&&gustIn(m[2])?[m[1],gustIn(m[2])]:undefined;
  };
  // Where the first wind blows from, how fast, and how fast in its gusts, for its parts along each runway and across it.
  let blows,windless=false,shown=unit;
  // A wind that has no direction has no arrow, only words.
  const loose=[];
  // Between which two bearings the first wind varies, or alone how strong it is at most from anywhere.
  let varies;
  // [240, 18] is one wind. ["24018KT", "30015KT"] is two.
  const winds=rows(take("winds","wind"),v=>turned(v[0])||variable(v[0])).map((e,i)=>{
    let from,speed,gust,label,per,low,high,calm=false;
    if(record(e)){from=field(e,"from","bearing","direction","dir","at");speed=field(e,"speed","knots","kt");gust=field(e,"gust","gusts","gusting","gustSpeed");label=field(e,"label","name","text")}
    else if(typeof e==="string"&&!turned(e)){
      // "240 at 18", or as a report writes it: "24018KT", with a gust "24018G25KT", and with no direction "VRB03KT".
      const told=reported(e);
      ({per,low,high,calm}=told);
      const m=calm||variable(told.said)?[]:/^\\s*(\\d{3}|vrb|variable)\\s*(?:\\u00b0|\\/|@|at|\\s)*\\s*(\\d{1,3}(?:\\.\\d+)?\\s*(?:kts?|knots)?\\s*(?:,?\\s*g.*)?)$/i.exec(told.said);
      if(!m||m[2]&&!paced(m[2])&&/g/i.test(m[2]))fail("winds",said(e)+" is not a wind. Write [from, speed], such as [240, 18]");
      from=calm?0:m[1]??"VRB";
      speed=calm?0:paced(m[2])?m[2]:m[2]&&parseFloat(m[2]);
    }else{
      const all=Array.isArray(e)?e:[e];
      const at=all.findIndex(v=>turned(v)||variable(v));
      from=all[at];
      const after=all.slice(at+1),numbers=after.filter(numeric);
      speed=numbers.length?numbers[0]:after.find(paced);
      // The second number is the gust. More of them are something else.
      if(numbers.length===2)gust=numbers[1];
      label=after.find(v=>typeof v==="string"&&!numeric(v)&&v!==speed);
    }
    // The gust is with the speed, by itself, or in the name.
    const both=paced(speed);
    if(both){speed=both[0];gust??=both[1]}
    gust??=gustIn(label);
    // The parts are those of the first wind that was written, so one that is not known yet has none, and the next does not take its place.
    if(!i&&speed==null&&unset(e))windless=true;
    if(from==null&&unset(e))return;
    if(from==null)fail("winds","a wind is [from, speed], such as [240, 18]");
    const bearing=variable(from)?undefined:deg(from,"winds");
    // A report says its unit. Where the answer asks for another one, the numbers are turned into that.
    const its=!per||given!=null&&!unit?unit:given==null||!paceOf(unit)?per:unit;
    const rate=per&&paceOf(its)?knots[per]/knots[paceOf(its)]:1;
    const tenths=v=>Math.round(v*10)/10;
    let most;
    if(on(gust)){
      const m=/^\\s*(\\d+\\.?\\d*)\\s*(?:kts?|knots)?\\s*$/i.exec(plain(gust)?String(read(gust)):"");
      most=Number(m?m[1]:gustIn(gust)??NaN);
      // An end of a runway is signed by the gust, so one that cannot be read is not left out.
      if(!(most>=0&&most<=1e6))fail("winds","a gust of "+said(gust)+" cannot be drawn. Write [from, speed, gust], such as [240, 18, 25]");
    }
    let words=bearing===undefined?"variable":three(bearing);
    if(!i){
      blows=[bearing];shown=its;
      if(low!==undefined)varies=[low,high];
    }
    if(speed!=null){
      const fast=numeric(speed)?parseFloat(speed)*rate:NaN;
      if(!(fast>=0&&fast<=1e6))fail("winds","a speed of "+said(speed)+" cannot be drawn. Write [from, speed] with a speed of 0 or more");
      if(!i)blows[1]=fast;
      words+=" at "+tenths(fast);
      if(most!==undefined)most*=rate;
      // One no stronger than the wind is none.
      if(!(tenths(most)>tenths(fast)))most=undefined;
      if(!i)blows[2]=most;
    }
    const gusts=most===undefined?"":", gusts "+tenths(most);
    if(speed!=null||gusts)words+=gusts+(its&&" "+its);
    if(low!==undefined)words+=", varying "+three(deg(low,"winds"))+" to "+three(deg(high,"winds"));
    // A name without a number gets the bearing and the speed after it, and so does one that is a gust and nothing else.
    const fit=(name,more)=>name.slice(0,80-more.length)+more;
    const bare=words;
    let name=text(label,60);
    if(gusts&&/^g(?:ust(?:s|ing)?)?:?(?:\\s+up)?(?:\\s+(?:to|of))?\\s*[\\d.]+\\s*(?:kts?|knots)?$/i.test(name))name="";
    if(name)words=!/\\d/.test(name)?fit(name," "+words):!gusts||name.split(/[^\\d.]+/).some(n=>parseFloat(n)===tenths(most))?name:fit(name,gusts+(its&&" "+its));
    if(calm||bearing===undefined){
      loose.push((name&&!/^wind$/i.test(name)?name+": ":"Wind ")+(calm?"calm":bare));
      if(!i&&!calm){windless=true;varies=[blows[2]??blows[1]]}
      return;
    }
    return [bearing,words];
  }).filter(Boolean);
  if(winds.length+loose.length>${compassMost.winds})fail("winds","at most ${compassMost.winds} winds fit on one rose, not "+(winds.length+loose.length));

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
    // Its name is the number of one end, or of both: "27", "09L/27R".
    const [near,far,more]=endsOf(label);
    if(heading==null&&!near){
      if(!turned(label))fail("strips","a runway is [heading, name], such as [270, \\"27\\"]");
      heading=label;
    }
    let at=heading==null?Number(near[0])%36*10:deg(heading,"strips");
    if(!near)return [at,two(tens(at)),two(other(tens(at)))];
    const n=Number(near[0]);
    for(const [number] of far?[near,far]:[near])if(!(Number(number)>=1&&Number(number)<=36))fail("strips","there is no runway "+number+". Runways are numbered 01 to 36");
    if(more||far&&Number(far[0])!==other(n))fail("strips",said(label)+" is not one runway. Its ends are half a turn apart, such as \\""+two(n)+"/"+two(other(n))+"\\". Write each runway as [heading, name] in strips");
    // How many tens of degrees a number is from the heading. The name may be that of the other end.
    const off=k=>{const d=Math.abs(k-tens(at))%36;return Math.min(d,36-d)};
    if(off(n)>3){
      if(off(other(n))>3)fail("strips","runway "+near[0]+" does not lie on "+three(at)+". Write [heading, name] with the heading of that runway, such as ["+n%36*10+", \\""+near[0]+"\\"]");
      at=(at+180)%360;
    }
    const side=near[1];
    return [at,(near[0].length>1?two(n):String(n))+side,two(other(n))+(far?far[1]:{L:"R",R:"L"}[side]??side)];
  });
  if(strips.length>${compassMost.strips})fail("strips","at most ${compassMost.strips} runways fit on one rose, not "+strips.length);

  // The ends of the runways, each with the way one lands there: 27 and then 09 for the first.
  const ends=strips.flatMap(([at,name,other])=>[[name,at],[other,at+180]]);
  // To a tenth, a half away from zero.
  const tenth=v=>Math.sign(v)*Math.round(Math.abs(v)*10+1e-9)/10||0;
  // The part of the first wind against someone who lands there, below zero from behind, and the part from the right, below zero from the left.
  // After them, where the wind has gusts, the part of a gust from the right.
  const split=([name,at])=>{
    const off=(blows[0]-at)*Math.PI/180;
    const cross=tenth(blows[1]*Math.sin(off)),gust=blows[2]===undefined?cross:tenth(blows[2]*Math.sin(off));
    return [name,tenth(blows[1]*Math.cos(off)),cross,...(gust===cross?[]:[gust])];
  };
  let limit=take("limit","crosswindLimit","maxCrosswind","max");
  if(!on(limit)&&limit!==0)limit=undefined;
  else{
    const [,far,its]=numeric(limit)?[0,limit]:/^\\s*([\\d.]+)\\s*([a-z/]+)\\s*$/i.exec(plain(limit)?read(limit):"")??[];
    const most=parseFloat(far);
    if(!(most>=0&&most<=1e6))fail("limit",said(limit)+" is not a speed. Write the most crosswind as a number, such as 12");
    // 12 kt is no limit for a wind in m/s: an end over it would be signed as within.
    const plainly=u=>u.toLowerCase().replace(/^(kts|knots?)$/,"kt").replace(/^mps$/,"m/s").replace(/^(kmh|kph)$/,"km/h");
    if(its&&shown&&plainly(its)!==plainly(shown))fail("limit",said(limit)+" is not in "+shown+", the unit of the wind. Write the most crosswind as a number in "+shown);
    limit=most;
  }
  const wanted=on(take("parts","components","split","resolve"))||limit!==undefined;
  if(wanted&&blows&&strips.length&&blows[1]===undefined&&!windless)fail("parts","a wind without a speed has no parts. Write [from, speed], such as [240, 18]");
  const parts=wanted&&strips.length&&blows&&!windless?ends.map(split):undefined;
  const amount=n=>tenth(n)+(shown&&" "+shown);
  if(varies?.length===1&&varies[0]!==undefined&&wanted&&strips.length){
    // From anywhere, it can be all across a runway.
    loose[0]+=", up to "+amount(varies[0])+" across any runway"+(limit===undefined?"":(varies[0]>limit?", over":", within")+" the limit of "+amount(limit));
  }else if(varies&&parts&&limit!==undefined){
    // An end that is within the limit for the wind as reported, and is not where that varies to.
    const [low,high]=varies,strong=blows[2]??blows[1];
    const inside=b=>((b-low)%360+360)%360<=((high-low)%360+360)%360;
    const worst=ends.map(([,at],i)=>{
      if(Math.abs(parts[i][3]??parts[i][2])>limit)return 0;
      return tenth(strong*Math.max(...[low,high,at+90,at-90].filter(inside).map(b=>Math.abs(Math.sin((b-at)*Math.PI/180)))));
    }).filter(n=>n>limit);
    if(worst.length)winds[0][1]+=", crosswind up to "+amount(Math.max(...worst));
  }
  // One end to point out, by its number or as the one that lands most into the wind.
  const pick=take("mark","marked","best","highlight");
  let mark=-1;
  if(on(pick)&&ends.length){
    if(pick===true||/^\\s*(best|true)\\s*$/i.test(read(pick))){
      // A wind that says no speed still says from where.
      if(blows&&blows[0]!==undefined&&blows[1]!==0)ends.forEach((end,i)=>{const into=e=>Math.cos((blows[0]-e[1])*Math.PI/180);if(mark<0||into(end)>into(ends[mark])+1e-9)mark=i});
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

  // Two others are not the two it was meant for.
  const gap=on(take("gap","angle","between","difference"))&&needles.length>1&&written.slice(0,2).every(Boolean);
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
  if(loose.length)rest.windNote=loose.join(". ");
  if(parts){rest.parts=parts;if(shown)rest.unit=shown;if(limit!==undefined)rest.limit=limit}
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
}`)();
