import * as z from 'zod';
import type { VectorsItem } from '../view/vectors.js';
import { guestHabits, paint } from './habits.js';

// The language side of `vectors`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one. The guest does
// the sums, so the words on the picture and the words beside it are the same.

/** The most arrows in one picture. */
export const vectorsMost = 6;
/** How many steps of length a person can drag an arrow to, at most. */
export const vectorsSteps = 9999;
/**
 * The place of a head travels as one number: its steps round, plus this many
 * times its steps of length. The largest is under what a chart code carries.
 */
export const vectorsBase = vectorsSteps + 1;

/** Every prop a model may write. The first of each line is its name, the others are habits. */
export const vectorsAttributes: readonly string[] = [
  'label', 'title', 'caption', 'name',
  'unit', 'units',
  'arrows', 'arrow', 'vectors', 'vector', 'forces',
  'xy',
  'chain', 'chained', 'tailToHead', 'headToTail',
  'sum', 'result', 'resultant', 'total', 'net',
  'resolve', 'along', 'axis', 'onto',
  'names', 'parts', 'components',
  'angle', 'between',
  'north', 'compass',
  'step', 'turnStep',
  'lengthStep', 'speedStep',
  'disabled',
  'onChange', 'onDrag',
];

const bearing = z.number().min(0).lt(360);
const said = z.string().trim().min(1).max(160);

/** The fields of a vectors item. Spread them into a strict object beside `tag` and `depth`. */
export const vectorsFields = {
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(24).optional(),
  arrows: z
    .array(z.tuple([z.string().trim().min(1).max(120), bearing, z.number().min(0).max(1e12), paint, z.enum(['to', 'from'])]))
    .min(1)
    .max(vectorsMost),
  sum: said.optional(),
  resolve: bearing.optional(),
  parts: z.tuple([said, said]).optional(),
  angle: z.int().min(0).max(180).optional(),
  north: z.literal(false).optional(),
  drag: z.literal(true).optional(),
  step: z.number().min(0.1).max(90).optional(),
  lengthStep: z.number().gt(0).max(1e12).optional(),
  disabled: z.literal(true).optional(),
};

/** What stops the arrows from being drawn, or nothing. Its fields have passed `vectorsFields`. */
export function checkVectors(p: VectorsItem): string | undefined {
  if ((p.resolve === undefined) !== (p.parts === undefined))
    return 'vectors resolve: the two parts need the bearing they lie along and across';
  if (p.angle !== undefined && p.sum === undefined && p.arrows.length < 2)
    return 'vectors angle: an angle is between two arrows';
  if (!p.drag) return p.step === undefined && p.lengthStep === undefined ? undefined : 'vectors step: only an arrow to move has steps';
  if (p.step === undefined || p.lengthStep === undefined) return 'vectors onChange: an arrow to move needs its steps';
  if (p.arrows[0][2] > p.lengthStep * vectorsSteps * (1 + 1e-9)) return 'vectors lengthStep: the first arrow is longer than its steps reach';
  return undefined;
}

/**
 * What the page sends for the head of the first arrow at a bearing and a
 * length, both on their steps: one number, or nothing where it cannot go.
 */
export function vectorsCode(p: VectorsItem, bearing: number, length: number): number | undefined {
  if (!p.drag || p.disabled || p.step === undefined || p.lengthStep === undefined) return undefined;
  const [turn, far] = [Math.round(bearing / p.step), Math.round(length / p.lengthStep)];
  if (!(turn >= 0 && turn * p.step < 360 + 1e-9 && far >= 1 && far <= vectorsSteps)) return undefined;
  return turn + vectorsBase * far;
}

/** What the page may send for the head of the first arrow: the number of `vectorsCode`. */
export function acceptsVectorsMove(p: VectorsItem, value: number): boolean {
  if (!p.drag || p.disabled || p.step === undefined || p.lengthStep === undefined || !Number.isInteger(value) || value < 0) return false;
  const [turn, far] = [value % vectorsBase, Math.floor(value / vectorsBase)];
  return turn * p.step < 360 + 1e-9 && far >= 1 && far <= vectorsSteps;
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls with the number of `vectorsCode`, alone or after a position as a chart
 * code has it. The guest turns the steps back into a bearing and a length, so
 * the answer gets exactly what the page shows. It uses the guest's `color`
 * and `read`.
 */
export const vectorsGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  const fail=(prop,why)=>{throw Error("vectors "+prop+": "+why)};
  const text=(v,most)=>plain(v)?cut(String(read(v)).replace(/\\s+/g," ").trim(),most):"";
  const said=v=>plain(v)?JSON.stringify(String(v).slice(0,40)):"that";
  const on=v=>v!=null&&v!==false&&v!==0&&v!==""&&v!=="false"&&v!=="none";
  // A bearing is degrees, also in a text such as "330°", or a point of the compass.
  const points=new Map(["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"].map((name,i)=>[name,i*22.5]));
  ["NORTH","NORTHEAST","EAST","SOUTHEAST","SOUTH","SOUTHWEST","WEST","NORTHWEST"].forEach((name,i)=>points.set(name,i*45));
  ["UP","RIGHT","DOWN","LEFT"].forEach((name,i)=>points.set(name,i*90));
  const numeric=v=>typeof v==="number"||typeof v==="string"&&/^\\s*-?(\\d+\\.?\\d*|\\.\\d+)(e[-+]?\\d+)?\\s*°?\\s*$/i.test(read(v));
  const pointed=v=>typeof v==="string"?points.get(read(v).trim().toUpperCase().replace(/^(NORTH|SOUTH)[ -](EAST|WEST)$/,"$1$2")):undefined;
  const num=v=>numeric(v)?parseFloat(v):NaN;
  const deg=(v,prop)=>{
    const at=pointed(v);
    const n=at!==undefined?at:num(v);
    if(!Number.isFinite(n)||Math.abs(n)>1e6)fail(prop,said(v)+" is not a bearing. Write degrees clockwise from the top, such as 330");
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
  const senses=new Map(Object.entries({from:"from",to:"to",toward:"to",towards:"to"}));
  const sense=v=>typeof v==="string"?senses.get(read(v).trim().toLowerCase()):undefined;
  const parted=v=>typeof v==="string"&&/^(xy|x,\\s*y|dxdy|components?)$/i.test(read(v).trim());
  // What a tuple holds beside its numbers: a name, then a color or which way. One word alone is a color if it names one.
  const worded=(words,kinds)=>{
    const out={};
    words.forEach((v,i)=>{
      const kind=i||words.length===1?kinds.find(([,is])=>is(v)!==undefined):undefined;
      if(kind&&out[kind[0]]===undefined)out[kind[0]]=kind[1](v);
      else if(out.label===undefined)out.label=v;
    });
    return out;
  };

  const given=take("unit","units");
  const unit=text(given,24);
  // A sign such as % or a degree stands against its number.
  const suffix=!unit?"":/^[%\\u00b0\\u2032\\u2033'"]/.test(unit)?unit:" "+unit;
  const group=t=>{const [whole,part]=t.split(".");return whole.replace(/\\B(?=(\\d{3})+$)/g,",")+(part?"."+part:"")};
  // A length as it is written: whole from 100, one decimal from 1, two digits that count below that. A half goes away from zero.
  // Out of whole numbers it is whole from 10.
  const amount=(v,whole)=>{
    const a=Math.abs(v);
    const t=a>=(whole?9.95:99.95)?String(Math.round(a)):a>=0.995?String(Math.round(a*10+1e-9)/10):a>0?String(Number(a.toPrecision(2))):"0";
    return (v<0&&Number(t)?"\\u2212":"")+group(t);
  };
  const rad=Math.PI/180;
  const bearingOf=(x,y)=>((Math.atan2(x,y)/rad)%360+360)%360;
  const off=take("north","compass");
  const north=!(off===false||off===0||off==="false"||off==="none");
  // Where something points when up is only up.
  const where=b=>{
    const at=Math.round(b)%360;
    return at===0?"up":at===90?"to the right":at===180?"down":at===270?"to the left":at<180?at+"\\u00b0 right of up":(360-at)+"\\u00b0 left of up";
  };

  const named=take("sum","result","resultant","total","net");
  const chain=on(take("chain","chained","tailToHead","headToTail"))||on(named);
  const line=take("resolve","along","axis","onto");
  // {editable && setWind} is no handler where it is not editable.
  const move=(handlers.onChange||undefined)??(handlers.onDrag||undefined);
  if(move!==undefined&&typeof move!=="function")fail("onChange","expected a function, such as onChange={(bearing, length) => setWind([bearing, length])}");
  // What a name says itself, its bearing and its length, as in "Wind 330° at 30". The number in "Leg 1", "2,000 ft" or "15°C" is neither.
  const tells=(words,bearing,length)=>{
    let way=false,far=false;
    for(const [,before,digits,after] of words.matchAll(/([a-z]|(?:\\bat\\s*|[@\\/]\\s*))?(\\d[\\d,]*(?:\\.\\d+)?)\\s*([^\\s\\d,.;:)]*)/gi)){
      const n=Number(digits.replace(/,/g,"")),near=0.51*10**-(digits.split(".")[1]??"").length,own=after.toLowerCase(),is=unit.toLowerCase();
      const alone=!/^[a-z]$/i.test(before??""),long=Math.abs(n-length)<=near;
      if(own[0]==="\\u00b0"){if(!/^.[cf]\\b/.test(own))way=true}
      // "5 knots" and "5kts" are 5 kt.
      else if(unit&&(own===is||long&&own&&own[0]===is[0]))far=true;
      // A digit by itself may count something, unless it is said to be a speed.
      else if(alone&&(digits.length>1||before)){
        if(long)far=true;
        else if(n<=360&&digits.length>1&&Math.abs((n%360)-bearing)<=near)way=true;
      }
    }
    return [way,far];
  };
  let written=take("arrows","arrow","vectors","vector");
  const forces=take("forces"),pushed=(written==null||!written.length)&&forces!=null;
  if(pushed)written=forces;
  // One that is undefined is a name that was not written right.
  const asked=written!==undefined&&!(Array.isArray(written)&&written.includes(undefined));
  if(!Array.isArray(written))written=written==null||written===false?[]:[written];
  // {windy && [...]} is nothing where it is not windy.
  written=written.filter(e=>e!=null&&e!==false&&e!==true);
  if(asked&&!written.length)return null;
  if(!written.some(e=>Array.isArray(e)||record(e)))written=written.length?[written]:[];
  // Where up is north an arrow says its bearing. Forces that are not split or added up have a north only by default, and none that means anything.
  const force=off===undefined&&(pushed||(unit?/^(?:[km]?N|lb[sf]?|kgf?|kips?|pounds?|(?:kilo)?newtons?|g|m\\/s(?:\\u00b2|\\^?2))$/i.test(unit)
    :written.some(e=>Object.values(e).some(v=>typeof v==="string"&&/\\b(?:lift|weight|drag|thrust|gravity|friction|tension)\\b/i.test(read(v))))));
  const bearings=north&&(!force||chain||line!=null&&line!==false);
  let whole=true;
  const every=on(take("xy"));
  // Whether an arrow has a place in it for something that is not there yet, as in ["Drift", null, null].
  const unset=e=>(Array.isArray(e)?e:record(e)?Object.values(e):[]).some(v=>v==null);
  const arrowOf=(e,i)=>{
    let a,b,more={},xy=every;
    if(record(e)){
      const dx=field(e,"dx","x"),dy=field(e,"dy","y");
      more={label:field(e,"label","name","text","title"),paint:paint(field(e,"paint","color","tone","stroke")),sense:sense(field(e,"sense"))};
      if(dx!=null||dy!=null){a=dx??0;b=dy??0;xy=true}
      else{
        a=field(e,"bearing","direction","angle","heading","to");
        // A record that says where it comes from is a wind.
        if(a==null){a=field(e,"from");if(a!=null)more.sense="from"}
        b=field(e,"length","magnitude","speed","size","value","amount");
      }
    }else{
      // The name, then two numbers. People also write the numbers first.
      const numbers=[],words=[];
      (Array.isArray(e)?e:[]).forEach((v,i)=>{
        if(numbers.length<2&&(numeric(v)||i>0&&pointed(v)!==undefined))numbers.push(v);
        else if(typeof v==="string")words.push(v);
      });
      [a,b]=numbers;
      if(words.some(parted))xy=true;
      more=worded(words.filter(v=>!parted(v)),[["paint",paint],["sense",sense]]);
    }
    // It is left out, unless a sum would be wrong without it or it is the first, which the rest goes by.
    if((a==null||b==null)&&unset(e)&&i&&!chain)return;
    if(a==null||b==null)fail("arrows","an arrow is [label, bearing, length], such as [\\"Wind\\", 330, 30]");
    let bearing,length;
    if(xy){
      // Across to the right and up, as on a graph.
      const dx=num(a),dy=num(b);
      if(!Number.isFinite(dx)||!Number.isFinite(dy))fail("arrows","the parts "+said(a)+" and "+said(b)+" are not two numbers. Write [label, dx, dy, \\"xy\\"], such as [\\"Lift\\", 0, 2400, \\"xy\\"]");
      // To twelve digits, which every engine agrees on.
      length=Number(Math.hypot(dx,dy).toPrecision(12));
      bearing=length?deg(bearingOf(dx,dy),"arrows"):0;
      more.sense="to";
    }else{
      length=num(b);
      if(!Number.isFinite(length))fail("arrows","the length "+said(b)+" is not a number. Write [label, bearing, length], such as [\\"Wind\\", 330, 30]");
      bearing=deg(a,"arrows");
      // A length below zero points the other way.
      if(length<0){length=-length;bearing=(bearing+180)%360}
    }
    if(length>1e12)fail("arrows","a length of "+said(b)+" is too long to draw. Count in a larger unit");
    whole=whole&&Number.isInteger(num(b))&&(!xy||Number.isInteger(num(a)));
    // A name alone gets the length after it, and before that the bearing it was written with.
    let words=text(more.label,Infinity),tail="";
    // What a name says past its place is not there to read.
    const from=more.sense==="from",turned=!i&&move&&length,[way,far]=tells(cut(words,80),bearing,length);
    if(!way&&!far){
      if(from)words=words.replace(/\\s+from$/i,"");
      // "Wind from the west" says from by itself.
      const said=length&&north&&(turned||bearings&&!xy)?(!from||/\\bfrom\\b/i.test(cut(words,80))?"":words?"from ":"From ")+three(bearing)+", ":"";
      tail=(words?" ":"")+said+amount(length)+suffix;
    }
    // One that a person turns says where it points, also where up is only up, or where its name has the length.
    if(turned&&!way&&(far||!north))tail+=", "+(from?"from ":"")+(north?three(bearing):where(bearing));
    // An arrow in the color of the page could not be seen.
    const p=more.paint==="paper"||more.paint==="tint"?"muted":more.paint;
    return [[words,tail],bearing,length,p??"ink",more.sense??"to"];
  };
  const drawn=written.map(arrowOf);
  const arrows=drawn.filter(Boolean);
  if(!arrows.length)fail("arrows","there is nothing to draw. Write arrows={[[label, bearing, length]]}, such as [[\\"Wind\\", 330, 30]]");
  if(arrows.length>${vectorsMost})fail("arrows","at most ${vectorsMost} arrows fit in one picture, not "+arrows.length);
  // A name is cut, and what was written after it is not. Two that differ stay two.
  const tails=arrows.map(a=>a[0][1]);
  cuts(arrows.map(a=>a[0][0]),Math.min(80,...tails.map(tail=>120-tail.length))).forEach((words,i)=>{arrows[i][0]=words+tails[i]});
  // Where an arrow points as it is drawn. A wind is written by where it comes from.
  const way=a=>a[4]==="from"?a[1]+180:a[1];
  const longest=Math.max(...arrows.map(a=>a[2]));
  // What is left of a sum that should be nothing is nothing.
  const tidy=v=>Math.abs(v)<=longest*1e-9?0:v;

  // The sum: from the first tail to the last head, with its bearing and its length.
  let sum,toward;
  if(chain){
    let x=0,y=0;
    for(const a of arrows){x+=a[2]*Math.sin(way(a)*rad);y+=a[2]*Math.cos(way(a)*rad)}
    const far=tidy(Math.hypot(x,y));
    if(far)toward=bearingOf(x,y);
    const size=amount(far,whole)+suffix;
    sum=(text(named===true?"":named,80)||"Sum")+" "+(!far?size:north?three(toward)+", "+size:size+", "+where(toward));
  }

  // The first arrow in two parts: along a bearing and across it.
  const pair=take("names","parts","components");
  let axis,parts;
  if(line!=null&&line!==false){
    axis=line===true?0:deg(line,"resolve");
    const [,b,far,,how]=arrows[0];
    const [first,second]=Array.isArray(pair)?pair:[];
    const fore=tidy(far*Math.cos((b-axis)*rad)),side=tidy(far*Math.sin((b-axis)*rad));
    let name=text(first,40)||"Along";
    // A headwind from behind is a tailwind.
    const tail=fore<0&&how==="from"&&/^head/i.test(name);
    if(tail)name=(name[0]==="H"?"Tail":"tail")+name.slice(4);
    const wide=amount(Math.abs(side));
    parts=[
      name+" "+amount(tail?-fore:fore)+suffix,
      (text(second,40)||"Across")+" "+wide+suffix+(wide==="0"?"":(how==="from"?" from the ":" to the ")+(side>0?"right":"left")),
    ];
  }

  // The angle between the first arrow and the second, or the sum where there is one. A third is not the second.
  let angle;
  if(on(take("angle","between"))&&arrows[0][2]){
    const second=chain?toward:drawn[1]&&drawn[1][2]?way(drawn[1]):undefined;
    if(second!==undefined)angle=Math.round(Math.abs(((second-way(arrows[0]))%360+540)%360-180));
  }

  let step=Number(read(take("step","turnStep")??1));
  step=step>0?Math.round(Math.min(90,Math.max(0.1,step))*1000)/1000:1;
  let pace=Number(read(take("lengthStep","speedStep")??0));
  const long=arrows[0][2];
  // Without a step of length: 1 for an arrow from 10 long, and elsewhere the power of ten that gives it ten steps or more.
  const power=n=>Number("1e"+n);
  if(!(pace>0))pace=long>=10&&long<10000?1:long>0?power(Math.floor(Math.log10(long))-(long<10?1:2)):1;
  // No arrow is more steps long than the page can send.
  if(long/pace>${vectorsSteps})pace=power(Math.ceil(Math.log10(long/${vectorsSteps})));
  const still=on(take("disabled"));
  const label=text(take("label","title","caption","name"),120)||"Vectors";

  for(const key of Object.keys(rest))delete rest[key];
  rest.label=label;
  if(unit)rest.unit=unit;
  rest.arrows=arrows;
  if(sum)rest.sum=sum;
  if(parts){rest.resolve=axis;rest.parts=parts}
  if(angle!==undefined)rest.angle=angle;
  if(!north)rest.north=false;
  if(still)rest.disabled=true;
  if(!move)return;
  rest.drag=true;
  rest.step=step;
  rest.lengthStep=pace;
  return (a,b)=>{
    const code=Math.round(Number(b===undefined?a:b));
    const turn=code%${vectorsBase},far=Math.floor(code/${vectorsBase});
    if(!(turn>=0&&turn*step<360+1e-9&&far>=1&&far<=${vectorsSteps}))return;
    return move(Number((turn*step%360).toFixed(3)),Number((far*pace).toPrecision(12)));
  };
}`)();
