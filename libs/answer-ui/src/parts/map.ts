import * as z from 'zod';
import type { MapItem } from '../view/map.js';
import { guestRunways, paint } from './habits.js';

// The language side of `map`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one. The guest does
// all the trigonometry, so the item holds only places east and north of the
// origin, in the unit of the map.

/** Every prop a model may write, with the other names people use for them. */
export const mapAttributes: readonly string[] = [
  'label',
  'unit',
  'span',
  'center',
  'places',
  'tracks',
  'rings',
  'arcs',
  'rays',
  'sectors',
  'runways',
  'wind',
  'move',
  'step',
  'disabled',
  'onMove',
  // Habits.
  'title',
  'name',
  'caption',
  'units',
  'width',
  'across',
  'extent',
  'centre',
  'middle',
  'points',
  'waypoints',
  'fixes',
  'airports',
  'markers',
  'routes',
  'paths',
  'legs',
  'lines',
  'circles',
  'radials',
  'bearings',
  'wedges',
  'areas',
  'runway',
  'mark',
  'drag',
  'movable',
  'onDrag',
  'onChange',
];

/** How many steps of range a moved place can be from the origin, at most. */
export const mapSteps = 9999;
/**
 * A move travels as one number, as the handle of a plot does: the bearing in
 * whole degrees, plus this many times the range in steps. The largest is
 * under what a chart code carries.
 */
export const mapBase = mapSteps + 1;

/** As far from the origin as anything may be, with room for a turn drawn at the edge. */
const most = 4e6;
const at = z.number().min(-most).max(most);
const size = z.number().gt(0).max(most);
const bearing = z.number().min(0).lt(360);
/** Where an arc ends: its start, and up to a full turn either way. */
const angle = z.number().gt(-360).lt(720);
const name = z.string().trim().min(1).max(60);
const words = z.string().max(80);
const kind = z.enum(['airport', 'vor', 'fix', 'aircraft', 'point', 'tower']);
/** A list of tuples that may end in a paint. */
const painted = <T extends [z.ZodType, ...z.ZodType[]]>(most: number, ...fields: T) =>
  z
    .array(z.union([z.tuple(fields), z.tuple([...fields, paint] as [...T, typeof paint])]))
    .min(1)
    .max(most)
    .optional();
const points = z
  .array(z.union([z.tuple([at, at]), z.tuple([at, at, z.number().min(-359).max(359)])]))
  .min(2)
  .max(64);

/** The fields of a map item. Spread them into a strict object beside `tag` and `depth`. */
export const mapFields = {
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(16).optional(),
  span: size.optional(),
  center: z.tuple([at, at]).optional(),
  places: z
    .array(z.union([z.tuple([name, at, at, kind]), z.tuple([name, at, at, kind, bearing])]))
    .min(1)
    .max(16)
    .optional(),
  tracks: painted(8, words, points, z.enum(['solid', 'dash', 'ghost'])),
  rings: painted(8, at, at, size, words),
  arcs: painted(8, at, at, size, bearing, angle, words),
  rays: painted(8, at, at, bearing, size, words),
  sectors: painted(8, at, at, size, bearing, angle, words),
  runways: z
    .array(z.tuple([at, at, bearing, z.number().min(0).max(most), z.string().regex(/^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/)]))
    .min(1)
    .max(8)
    .optional(),
  wind: z.tuple([bearing, z.number().min(0).max(999), z.string().trim().min(1).max(12)]).optional(),
  move: z.int().min(0).max(15).optional(),
  drag: z.literal(true).optional(),
  step: size.optional(),
  disabled: z.literal(true).optional(),
};

/** What stops a map from being drawn, or nothing. Its fields have passed `mapFields`. */
export function checkMap(p: MapItem): string | undefined {
  const { places = [], tracks = [], rings = [], arcs = [], rays = [], sectors = [], runways = [] } = p;
  if (![places, tracks, rings, arcs, rays, sectors, runways].some((list) => list.length))
    return 'map: there is nothing to draw';
  for (const [, path] of tracks) {
    if (path[0].length > 2) return 'map: a track starts at a position, not in a turn';
    for (let i = 1; i < path.length; i++) {
      const [x, y, sweep] = path[i];
      if (sweep === undefined) continue;
      // An arc is known by its two ends and how far it turns between them.
      if (sweep === 0 || (x === path[i - 1][0] && y === path[i - 1][1]))
        return 'map: a turn in a track must turn, and end somewhere else than it starts';
    }
  }
  for (const [, , , from, to] of [...arcs, ...sectors])
    if (to === from || Math.abs(to - from) > 360) return 'map: an arc runs from one bearing to another, a full turn at most';
  if ((p.move === undefined) !== (p.step === undefined) || (p.move === undefined) === !!p.drag || (p.move !== undefined && !places[p.move]))
    return 'map: a place to move needs its place and its step';
  return undefined;
}

/** A move a person may make: a bearing in whole degrees and a range in steps, as one number. */
export function acceptsMapMove(p: MapItem, value: number): boolean {
  return !!p.drag && !p.disabled && Number.isInteger(value) && value >= 0 && value % mapBase < 360 && value < mapBase * (mapSteps + 1);
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls when a person moves the aircraft: `(1, bearing + mapBase * steps)`,
 * with the bearing in whole degrees and the range in steps of `step`, both
 * from the origin. The answer's `onMove` gets the bearing and the range.
 *
 * A position is `[bearing, range]` from the origin, the name of a place,
 * `[name, bearing, range]` from that place, `[east, north, "xy"]`, or a record
 * of `x` and `y` or of `bearing` and `range`, with `from` for a place.
 *
 * It uses the guest's `word`, `color` and `read`.
 */
export const mapGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestRunways}
  const fail=(prop,why)=>{throw Error("map"+(prop?" "+prop:"")+": "+why)};
  // The first name is ours. The others are what people also call it.
  const take=(...names)=>{
    let found;
    for(const n of names){if(found===undefined&&rest[n]!=null)found=rest[n];delete rest[n]}
    return found;
  };
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  // The fields of a record carry a dollar sign.
  const field=(v,...names)=>{for(const n of names)if(v["$"+n]!=null)return v["$"+n]};
  const text=v=>typeof v==="string"?read(v).trim():"";
  const quoted=v=>JSON.stringify(String(v).slice(0,40));
  const numeric=v=>typeof v==="number"?Number.isFinite(v):typeof v==="string"&&read(v).trim()!==""&&Number.isFinite(Number(v));
  const num=v=>Number(v);
  const tidy=n=>Number(n.toPrecision(12))||0;
  const turn=b=>tidy(((b%360)+360)%360)%360;
  // Quarter turns are exact, so that due north is straight up.
  const sin=b=>{const m=turn(b);return m===0||m===180?0:m===90?1:m===270?-1:Math.sin(m*Math.PI/180)};
  const cos=b=>sin(b+90);
  const off=(p,b,r)=>[tidy(p[0]+r*sin(b)),tidy(p[1]+r*cos(b))];
  const bearing=(a,b)=>turn(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI);
  const far=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const same=(a,b)=>far(a,b)<=1e-9*(1+Math.abs(b[0])+Math.abs(b[1]));
  const three=b=>String(Math.round(turn(b))%360||360).padStart(3,"0");
  const tones=new Map(Object.entries({success:"good",ok:"good",positive:"good",green:"good",warning:"warn",caution:"warn",amber:"warn",yellow:"warn",orange:"warn",danger:"bad",error:"bad",negative:"bad",red:"bad",critical:"bad",note:"info",blue:"info",neutral:"info",white:"paper",black:"ink",gray:"muted",grey:"muted",accent:"signal",primary:"signal",magenta:"signal"}));
  // A paint by any of its names, or nothing for a word that is none.
  const paint=v=>{
    if(typeof v!=="string")return;
    const name=read(v).trim().toLowerCase();
    const p=color(tones.get(name)??name);
    return ["ink","muted","signal","tint","paper","good","warn","bad","info"].includes(p)||/^#[0-9a-f]{6}$/.test(p)?p:undefined;
  };
  const kinds=new Map(Object.entries({airport:"airport",airfield:"airport",field:"airport",aerodrome:"airport",vor:"vor",vortac:"vor","vor-dme":"vor","vor/dme":"vor",vordme:"vor",navaid:"vor",station:"vor",fix:"fix",waypoint:"fix",wpt:"fix",intersection:"fix",aircraft:"aircraft",airplane:"aircraft",aeroplane:"aircraft",plane:"aircraft",ownship:"aircraft",traffic:"aircraft",helicopter:"aircraft",point:"point",dot:"point",place:"point",city:"point",town:"point",tower:"tower",obstacle:"tower",antenna:"tower",mast:"tower"}));
  const styles=new Map(Object.entries({solid:"solid",flown:"solid",actual:"solid",dash:"dash",dashed:"dash",dotted:"dash",planned:"dash",plan:"dash",alternate:"dash",alternative:"dash",ghost:"ghost",faint:"ghost",faded:"ghost",dim:"ghost",previous:"ghost",was:"ghost",history:"ghost"}));
  const side=v=>{
    const t=text(v).toLowerCase();
    return /^(r|right|rh|cw|clockwise|standard)$/.test(t)?1:/^(l|left|lh|ccw|counterclockwise|anticlockwise|nonstandard|non-standard)$/.test(t)?-1:0;
  };
  // A list of entries. One entry written without a list around it is a list of one.
  const rows=(v,prop,one)=>{
    if(v==null)return [];
    if(record(v))return [v];
    if(!Array.isArray(v))fail(prop,"expected a list");
    const types=new Set(v.map(e=>typeof e));
    return v.length&&(one?one(v):(v[0]===null||typeof v[0]!=="object")&&types.size>1)?[v]:v;
  };

  // Without a name it says what it is.
  let label=take("label","title","name","caption");
  if(label==null||label===false||!word(label).trim())label="Map";
  const unit=take("unit","units");
  const span=take("span","width","across","extent");
  const center=take("center","centre","middle");
  const places=rows(take("places","points","waypoints","fixes","airports","markers"),"places");
  const tracks=rows(take("tracks","routes","paths","legs","lines"),"tracks",v=>typeof v[0]==="string"&&Array.isArray(v[1])&&v.slice(2).every(e=>typeof e==="string"));
  const rings=rows(take("rings","circles"),"rings");
  const arcs=rows(take("arcs"),"arcs");
  const rays=rows(take("rays","radials","bearings"),"rays");
  const sectors=rows(take("sectors","wedges","areas"),"sectors");
  // One runway is a place and what is known of it: no list of runways is all words and numbers.
  const runways=rows(take("runways","runway"),"runways",v=>v[0]===null||typeof v[0]!=="object");
  const wind=take("wind");
  const move=take("move","mark","drag","movable");
  const step=take("step");
  const still=take("disabled");
  const hears=handlers&&typeof handlers==="object"?handlers:{onChange:handlers};
  const on=take("onMove")??hears.onMove??hears.onDrag??hears.onChange;
  rest.label=word(label).trim().slice(0,120);
  const u=unit!=null&&word(unit).trim()?word(unit).trim().slice(0,16):"";
  if(u)rest.unit=u;
  for(const [what,all,cap] of [["places",places,16],["tracks",tracks,8],["rings",rings,8],["arcs",arcs,8],["rays",rays,8],["sectors",sectors,8],["runways",runways,8]])
    if(all.length>cap)fail("","at most "+cap+" "+what);

  const how="a position is [bearing, range] from the center, the name of a place, or [name, bearing, range] from that place";
  const flat="never latitude and longitude. Give bearing and range from a named place";
  // Names first, so that a place can be given from one that comes after it.
  const names=places.map(e=>{
    const n=record(e)?field(e,"name","label","id"):Array.isArray(e)?e[0]:e;
    if(typeof n!=="string"&&typeof n!=="number"||!String(read(n)).trim())fail("places","a place is [name, bearing, range, kind?, heading?]");
    return String(n).trim().slice(0,60);
  });
  const named=v=>{
    const t=String(read(v)).trim();
    let i=names.indexOf(t);
    if(i<0){const low=t.toLowerCase();i=names.findIndex(n=>n.toLowerCase()===low)}
    return i;
  };
  const middle=v=>typeof v==="string"&&named(v)<0&&["center","centre","origin"].includes(text(v).toLowerCase());
  const spots=[],busy=new Set();
  const xy=(x,y,prop)=>{
    if(!(Math.abs(x)<=1e6&&Math.abs(y)<=1e6))fail(prop,"a position is too far from the center. Use a larger unit");
    return [tidy(x),tidy(y)];
  };
  const polar=(base,b,r,prop)=>{
    if(num(r)<0)fail(prop,"a range cannot be below zero. A position is [bearing, range]: "+flat);
    return xy(base[0]+num(r)*sin(num(b)),base[1]+num(r)*cos(num(b)),prop);
  };
  const at=(v,prop)=>{
    if(typeof v==="string"){
      const i=named(v);
      if(i>=0)return spot(i);
      if(middle(v))return [0,0];
      fail(prop,quoted(text(v))+" is not one of places: "+how);
    }
    if(Array.isArray(v)){
      if(v.length===1&&typeof v[0]!=="number")return at(v[0],prop);
      const [a,b,c]=v;
      if(typeof a==="string"&&(named(a)>=0||!numeric(a))&&numeric(b)&&numeric(c))return polar(at(a,prop),b,c,prop);
      if(numeric(a)&&numeric(b))return typeof c==="string"&&/^(xy|x,y|en)$/i.test(text(c))?xy(num(a),num(b),prop):polar([0,0],a,b,prop);
    }
    if(record(v)){
      if(field(v,"lat","latitude","lon","lng","long","longitude")!==undefined)fail(prop,flat);
      const from=field(v,"from","of","place","at","position");
      const base=from===undefined?[0,0]:at(from,prop);
      const x=field(v,"x","east"),y=field(v,"y","north");
      if(numeric(x)&&numeric(y))return xy(base[0]+num(x),base[1]+num(y),prop);
      const b=field(v,"bearing","radial","brg","direction"),r=field(v,"range","distance","dist","dme");
      if(numeric(b)&&numeric(r))return polar(base,b,r,prop);
      if(from!==undefined)return base;
      const own=field(v,"name");
      if(own!==undefined)return at(own,prop);
    }
    fail(prop,how);
  };
  // Where a place is, and what was written after that.
  const placed=i=>{
    const e=places[i];
    if(record(e)){
      const there=field(e,"x","east","y","north","bearing","radial","brg","range","distance","dist","dme","from","of","place","at","position","lat","latitude","lon","lng","long","longitude")!==undefined;
      return [there?at(e,"places"):[0,0],[field(e,"kind","type","symbol"),field(e,"heading","hdg","track","course")]];
    }
    if(!Array.isArray(e))return [[0,0],[]];
    let r=e.slice(1);
    const other=v=>typeof v==="string"&&(named(v)>=0&&named(v)!==i||middle(v));
    // A word that is a kind is one, unless another place has that very name. It may come before the position.
    // So is the place's own name, as in ["House", "house"], which cannot say where it is.
    const symbol=v=>typeof v==="string"&&!numeric(v)&&(named(v)===i||kinds.has(text(v).toLowerCase())&&!names.some((n,k)=>k!==i&&n===text(v)));
    const off=()=>other(r[0])&&numeric(r[1])&&numeric(r[2]);
    if(symbol(r[0])&&!off())r=[...r.slice(1),r[0]];
    if(off())return [at(r.slice(0,3),"places"),[...r.slice(3),symbol(r[0])?r[0]:null]];
    if(numeric(r[0])&&numeric(r[1])){
      const n=typeof r[2]==="string"&&/^(xy|x,y|en)$/i.test(text(r[2]))?3:2;
      return [at(r.slice(0,n),"places"),r.slice(n)];
    }
    if(Array.isArray(r[0])||record(r[0]))return [at(r[0],"places"),r.slice(1)];
    // The name of another place alone is that place, also where the name is a number, such as "3".
    if(typeof r[0]==="string"&&text(r[0])&&!symbol(r[0])&&(other(r[0])||!numeric(r[0]))){
      if(!other(r[0]))fail("places","the position of "+quoted(names[i])+" is "+quoted(text(r[0]))+", which is neither one of places nor a kind of place: "+how);
      return [at(r[0],"places"),r.slice(1)];
    }
    // No position: the place is the center of the map.
    return [[0,0],r];
  };
  const tails=[];
  const spot=i=>{
    if(spots[i])return spots[i];
    if(busy.has(i))fail("places","places are given from each other in a circle. Give one of them from the center");
    busy.add(i);
    const [p,tail]=placed(i);
    tails[i]=tail;
    return spots[i]=p;
  };
  const drawn=names.map((n,i)=>{
    const [x,y]=spot(i);
    const tail=tails[i].filter(v=>v!=null);
    const known=tail.map(v=>typeof v==="string"?kinds.get(text(v).toLowerCase()):undefined).find(k=>k);
    // A word that is no kind of ours is a plain point. No word is an airport.
    const kind=known??(tail.some(v=>typeof v==="string"&&!numeric(v))?"point":"airport");
    const heading=tail.find(numeric);
    return kind==="aircraft"&&heading!==undefined?[n,x,y,kind,turn(num(heading))]:[n,x,y,kind];
  });
  // Every point that is drawn, for the reach of the map.
  const all=drawn.map(p=>[p[1],p[2]]);
  const length=(v,prop,what)=>{
    if(!(num(v)>0))fail(prop,what);
    if(num(v)>1e6)fail(prop,"a length is too large. Use a larger unit");
    return tidy(num(v));
  };

  // Runways come before the rest, so that the airport of one can be named there.
  const strips=runways.map(e=>{
    const form="a runway is [place, heading, length?, number?]";
    let where,tail;
    if(record(e)){where=field(e,"place","at","airport","name");tail=[field(e,"heading","hdg","direction"),field(e,"length","long"),field(e,"number","runway","id")].filter(v=>v!=null)}
    else if(Array.isArray(e)){if(typeof e[0]==="number")tail=e;else{where=e[0];tail=e.slice(1)}}
    else fail("runways",form);
    let p=[0,0];
    if(typeof where==="string"&&named(where)<0&&!middle(where)){
      // A name that is no place yet is the airport the map is about.
      const taken=drawn.find(q=>q[1]===0&&q[2]===0);
      const n=text(where).slice(0,60);
      if(!n)fail("runways",form);
      if(taken)fail("runways",quoted(n)+" is not one of places, and "+quoted(taken[0])+" is at the center already. Add ["+quoted(n)+", bearing, range] to places");
      if(drawn.length>=16)fail("","at most 16 places");
      names.push(n);spots.push(p);drawn.push([n,0,0,"airport"]);
    }else if(where!=null)p=at(where,"runways");
    let nums=tail.filter(v=>typeof v==="number"&&Number.isFinite(v));
    // Of a number for both ends, such as "09L/27R", the one the heading is of. Without a heading, the first.
    const signs=tail.map(v=>typeof v==="string"?endsOf(v).filter(([n])=>Number(n)>=1&&Number(n)<=36):[]).find(ends=>ends.length)??[];
    let heading=nums[0];
    const sign=signs.find(([n])=>heading!==undefined&&Math.abs(((heading-n*10)%360+540)%360-180)<=15)??signs[0];
    if(sign){
      // The number alone says which way the runway points, to ten degrees. A
      // first number that points elsewhere is no heading: it is the length.
      const shown=Number(sign[0])*10;
      if(heading===undefined||Math.abs(((heading-shown)%360+540)%360-180)>15){heading=shown;nums=[shown,...nums]}
    }
    if(heading===undefined)fail("runways",form);
    heading=turn(heading);
    const long=nums[1]>0?length(nums[1],"runways",form):0;
    const third=Number.isInteger(nums[2])&&nums[2]>=1&&nums[2]<=36?String(nums[2]):undefined;
    // A number that is written stays as it is written: 9, or 09.
    const number=sign?sign[0]+sign[1]:(third??String(Math.round(heading/10)%36||36)).padStart(2,"0");
    all.push(off(p,heading,long/2),off(p,heading+180,long/2));
    return [p[0],p[1],heading,long,number];
  });

  // The heading a track has where it starts, if it starts at an aircraft.
  const facing=e=>{
    const n=Array.isArray(e)&&e.length===1?e[0]:e;
    const i=typeof n==="string"?named(n):-1;
    return i>=0?drawn[i][4]:undefined;
  };
  const turning=e=>Array.isArray(e)&&typeof e[0]==="string"&&/^(turn|arc)$/i.test(text(e[0]))&&named(e[0])<0||record(e)&&field(e,"turn")!==undefined;
  const holding=e=>Array.isArray(e)&&typeof e[0]==="string"&&text(e[0]).toLowerCase()==="hold"&&named(e[0])<0;
  // A racetrack: from the fix round to the fix again, so the arrow is on the inbound leg.
  const hold=e=>{
    const tail=e.slice(2);
    const [inbound,leg,radius]=tail.filter(numeric).map(num);
    const way=tail.map(side).find(s=>s)??1;
    const form='a hold is ["hold", fix, inboundCourse, "left" or "right", legLength]';
    if(e[1]==null||inbound===undefined||leg===undefined)fail("tracks",form);
    const long=length(leg,"tracks",form);
    // A turn at standard rate is as wide as a minute's leg is long, over pi.
    const r=radius>0?length(radius,"tracks",form):tidy(long/Math.PI);
    const fix=at(e[1],"tracks"),out=inbound+180;
    const abeam=off(fix,inbound+90*way,2*r);
    return [fix,[...abeam,180*way],off(abeam,out,long),[...off(fix,out,long),180*way],fix];
  };
  const route=(written,name)=>{
    if(holding(written))return hold(written);
    if(written.length===1&&holding(written[0]))return hold(written[0]);
    const out=[];
    let head;
    written.forEach((e,i)=>{
      const last=out[out.length-1];
      if(!turning(e)){
        const p=at(e,"tracks");
        if(!last)head=facing(e);
        else if(same(last,p))return;
        else head=bearing(last,p);
        out.push(p);
        return;
      }
      const args=record(e)?[field(e,"turn","side","direction"),field(e,"radius","r")]:e.slice(1);
      const form='a turn is ["turn", "left" or "right", radius], between two positions';
      const next=written[i+1];
      if(!last||next===undefined||turning(next))fail("tracks","the turn in "+quoted(name)+" needs a position before it and one after it: "+form);
      if(head===undefined)fail("tracks","the turn in "+quoted(name)+" has no leg before it to turn from. Start the track one position earlier");
      const r=length(args.find(numeric),"tracks",form);
      const to=at(next,"tracks");
      // Without a side it turns the short way, toward the next position.
      const right=(to[0]-last[0])*cos(head)-(to[1]-last[1])*sin(head);
      const way=args.map(side).find(s=>s)??(right<0?-1:1);
      const c=off(last,head+90*way,r),reach=far(c,to);
      if(reach<r*(1-1e-9))fail("tracks","the turn of radius "+r+" in "+quoted(name)+" cannot reach the next position, which lies inside the turn. Make the radius smaller, or move the position away");
      // It leaves the circle where its tangent points at the next position.
      const lead=Math.acos(Math.min(1,r/reach))*180/Math.PI;
      const from=bearing(c,last);
      let sweep=turn(way*(bearing(c,to)-way*lead-from));
      if(sweep>360-1e-6)sweep=0;
      if(sweep<1e-6)return;
      // More than half a turn is two arcs, so each can be drawn one way only.
      const parts=sweep>180?2:1;
      for(let k=1;k<=parts;k++)out.push([...off(c,from+way*sweep*k/parts,r),tidy(way*sweep/parts)]);
      head=turn(head+way*sweep);
    });
    if(out.length<2)fail("tracks",quoted(name)+" needs two positions or more");
    return out;
  };
  const paths=tracks.map(e=>{
    let name,written,tail=[];
    if(record(e)){
      name=field(e,"label","name","title");
      written=field(e,"positions","points","path","via","route","legs");
      tail=[field(e,"style","kind","type"),field(e,"paint","color","tone","stroke")];
    }else if(Array.isArray(e)){
      // Positions alone are a track without a label.
      const bare=e[0]!==null&&typeof e[0]==="object"||holding(e)&&numeric(e[2])||e.length>1&&e.every(v=>typeof v==="string"&&named(v)>=0);
      if(bare)written=e;
      else{name=e[0];written=e[1];tail=e.slice(2)}
    }
    if(!Array.isArray(written))fail("tracks","a track is [label, positions, style?]");
    if(written.length>32)fail("tracks","at most 32 positions in a track");
    const title=name==null?"":word(name).trim().slice(0,80);
    const points=route(written,title);
    for(const p of points)all.push(p);
    const style=tail.map(v=>typeof v==="string"?styles.get(text(v).toLowerCase()):undefined).find(s=>s)??"solid";
    const p=tail.map(paint).find(v=>v);
    return p?[title,points,style,p]:[title,points,style];
  });
  // An aircraft with no heading has that of the track it is on.
  for(const place of drawn){
    if(place[3]!=="aircraft"||place.length>4)continue;
    const here=[place[1],place[2]];
    find:for(const [,points] of paths)for(let i=0;i<points.length;i++){
      const a=points[i],b=points[i+1];
      const straight=b&&b.length<3;
      const span=straight?far(a,b):0;
      const along=straight?((here[0]-a[0])*(b[0]-a[0])+(here[1]-a[1])*(b[1]-a[1]))/span:0;
      const beside=straight?Math.abs((here[0]-a[0])*(b[1]-a[1])-(here[1]-a[1])*(b[0]-a[0]))/span:1;
      if(straight&&along>=-1e-9*span&&along<span&&beside<=1e-6*span){place.push(bearing(a,b));break find}
      if(!b&&same(a,here)&&a.length<3){place.push(bearing(points[i-1],a));break find}
    }
  }

  // What stands around a place: where, its numbers, its label and its paint.
  const part=(e,prop,form,count,...fields)=>{
    if(typeof e==="number")e=[e];
    let p,tail;
    if(record(e)){
      const where=field(e,"place","at","around","center","centre","station","of");
      p=where===undefined?[0,0]:at(where,prop);
      tail=[...fields.map(keys=>field(e,...keys)),field(e,"label","name","text"),field(e,"paint","color","tone")].filter(v=>v!=null);
    }else if(Array.isArray(e)){
      if(typeof e[0]==="number"){p=[0,0];tail=e}
      else{if(e[0]==null)fail(prop,form);p=at(e[0],prop);tail=e.slice(1)}
    }else fail(prop,form);
    // A number written as text is a number where one is missing still.
    const nums=[],said=[];
    for(const v of tail){
      if(typeof v==="number"){if(Number.isFinite(v))nums.push(v)}
      else if(typeof v!=="string")continue;
      else if(nums.length<count&&numeric(v))nums.push(num(v));
      else said.push(v);
    }
    // The last word that names a paint is the paint. The first other word is the label.
    let k=-1;
    said.forEach((w,i)=>{if(paint(w))k=i});
    const name=said.find((w,i)=>i!==k);
    return {p,nums,label:name===undefined?"":text(name).slice(0,80),paint:k<0?undefined:paint(said[k])};
  };
  const done=(row,p)=>p?[...row,p]:row;
  const amount=n=>String(tidy(n))+(u?" "+u:"");
  const round=rings.map(e=>{
    const form="a ring is [place, radius, label?]";
    const {p,nums,label,paint}=part(e,"rings",form,1,["radius","r","range","distance"]);
    const r=length(nums[0],"rings",form);
    all.push([p[0]-r,p[1]-r],[p[0]+r,p[1]+r]);
    // A ring says how far out it is.
    return done([p[0],p[1],r,label||amount(r)],paint);
  });
  const bent=(list,prop,form,clockwise)=>list.map(e=>{
    const {p,nums,label,paint}=part(e,prop,form,3,["radius","r","range","distance","dme"],["from","start","fromBearing"],["to","end","toBearing"]);
    if(nums.length<3)fail(prop,form);
    const r=length(nums[0],prop,form),from=turn(nums[1]);
    let by=nums[2]-nums[1];
    if(clockwise){
      by=turn(by);
      if(by===0&&nums[2]===nums[1])fail(prop,"a sector needs two different bearings, clockwise from the first to the second");
      if(by===0)by=360;
    }else{
      if(by===0)fail(prop,"an arc needs two different bearings");
      // The short way round, as an arc from R-350 to R-010 is flown.
      if(by%360===0)by=360;
      else if(Math.abs(by)>180)by=((by%360)+540)%360-180;
    }
    all.push([p[0]-r,p[1]-r],[p[0]+r,p[1]+r]);
    return done([p[0],p[1],r,from,tidy(from+by),label],paint);
  });
  const curved=bent(arcs,"arcs","an arc is [place, radius, fromBearing, toBearing, label?]",false);
  const wedges=bent(sectors,"sectors","a sector is [place, radius, fromBearing, toBearing, label?], clockwise",true);
  if(!drawn.length&&!paths.length&&!round.length&&!curved.length&&!wedges.length&&!strips.length&&!rays.length)
    fail("","there is nothing to draw. Give places, tracks, rings, arcs, rays, sectors or runways");
  const wide=(of=all)=>{
    const xs=of.map(p=>p[0]),ys=of.map(p=>p[1]);
    return of.length?Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)):0;
  };
  const across=numeric(span)&&num(span)>0?length(span,"span","span is how far across the map is"):undefined;
  const lines=rays.map(e=>{
    const form="a ray is [place, bearing, length, label?]";
    const {p,nums,label,paint}=part(e,"rays",form,2,["bearing","radial","course","direction"],["length","range","distance","to"]);
    if(nums.length<1)fail("rays",form);
    const b=turn(nums[0]);
    // Without a length it reaches as far as the rest of the map does.
    const long=nums[1]>0?length(nums[1],"rays",form):tidy(Math.max(...all.map(q=>far(p,q)),0)||((across??wide())||10)/2);
    return {row:[p[0],p[1],b,long,label||three(b)+"\\u00b0"],paint};
  }).map(({row,paint})=>{all.push(off(row,row[2],row[3]));return done(row,paint)});

  if(drawn.length)rest.places=drawn;
  if(paths.length)rest.tracks=paths;
  if(round.length)rest.rings=round;
  if(curved.length)rest.arcs=curved;
  if(lines.length)rest.rays=lines;
  if(wedges.length)rest.sectors=wedges;
  if(strips.length)rest.runways=strips;
  if(across!==undefined)rest.span=across;
  if(center!=null)rest.center=at(center,"center");
  if(wind!=null){
    let from,speed,per;
    if(typeof wind==="string"){
      // 31015KT, as a station reports it, or 310 at 15.
      const m=/^\\s*(\\d{3})(\\d{2,3})(?:G\\d{2,3})?\\s*(KT|MPS|KMH)\\s*$/i.exec(read(wind));
      const w=m||/^\\s*(\\d{1,3})\\D+?(\\d{1,3}(?:\\.\\d+)?)\\s*([a-z/]+)?\\s*$/i.exec(read(wind));
      if(w){from=w[1];speed=w[2];per=m?m[3].toLowerCase():w[3]}
    }else if(Array.isArray(wind))[from,speed,per]=wind;
    else if(record(wind)){from=field(wind,"from","direction","dir","bearing");speed=field(wind,"speed","kt","knots","velocity");per=field(wind,"unit","units")}
    if(numeric(from)&&numeric(speed)&&num(speed)>=0&&num(speed)<=999)
      rest.wind=[turn(num(from)),tidy(num(speed)),typeof per==="string"&&text(per)?text(per).slice(0,12):"kt"];
  }
  if(still===true||still==="true"||still===1)rest.disabled=true;
  if(on!=null&&typeof on!=="function")fail("onMove","expected a function, such as onMove={(bearing, range) => setAt([bearing, range])}");
  if(!on)return;
  let i=drawn.findIndex(p=>p[3]==="aircraft");
  if(typeof move==="string"){
    i=named(move);
    if(i<0)fail("move",quoted(text(move))+" is not one of places");
  }
  if(i<0)fail("onMove",'there is no aircraft in places to move. Add ["You", bearing, range, "aircraft"], or name a place with move');
  // A hundredth of the way across, rounded down to a number that reads well.
  // Across what stays where it is: a step that changed as the place moves
  // would give what the page sends another meaning in the next frame.
  const fixed=all.filter((_,k)=>k!==i);
  const reach=(across??wide(fixed))||10;
  let size=numeric(step)&&num(step)>0?num(step):0;
  if(!size){
    const rough=reach/100,power=Number("1e"+Math.floor(Math.log10(rough)));
    size=([5,2,1].find(n=>n*power<=rough*(1+1e-9))??1)*power;
  }
  size=tidy(Math.min(1e6,Math.max(size,(reach+Math.max(...fixed.map(p=>far([0,0],p)),0))/${mapSteps})));
  rest.move=i;
  rest.drag=true;
  rest.step=size;
  return (at,value)=>{
    if(value===undefined)value=at;
    value=Math.round(value);
    if(!(value>=0&&value%${mapBase}<360))return;
    return on(value%${mapBase},tidy(Math.floor(value/${mapBase})*size));
  };
}`)();
