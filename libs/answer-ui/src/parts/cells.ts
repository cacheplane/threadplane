import * as z from 'zod';
import type { CellsItem } from '../view/cells.js';
import { jsLiteral } from '../js-literal.js';
import { guestHabits, paint } from './habits.js';

// The language side of `cells`: the props a model may write, how the guest
// turns them into an item, and what the host accepts as one.

/** The most cells in all rows together, and the most rows. A press says which cell in one number below 128. */
export const cellsMost = 128;
export const cellsRows = 12;
/** The most characters a cell holds, of which the page shows twelve, and the most in a caption or a name. */
export const cellText = 60;
export const cellName = 40;
/** The most pointers, and the most spans. */
export const cellsMarks = 8;
// Line breaks, control characters and halves of a character, as in a text field.
const unfit = String.raw`[\p{Cc}\p{Cs}\u2028\u2029]`;
const paints = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'];
/** Other words for a color. */
const tones = {
  good: 'success ok positive green',
  warn: 'warning caution amber yellow orange',
  bad: 'danger error negative red critical',
  info: 'note blue neutral',
  paper: 'white',
  ink: 'black',
  muted: 'gray grey',
  signal: 'accent primary magenta',
};
/** Words where the paint of a cell goes that say how to draw it. */
const looks = {
  mark: 'mark marked highlight highlighted active current selected',
  dim: 'dim dimmed faint faded visited discarded',
  hatch: 'hatch hatched striped padding unused',
};
const pairs = (words: Record<string, string>) =>
  jsLiteral(Object.entries(words).flatMap(([name, others]) => others.split(' ').map((other) => [other, name])));

/** Every prop a model may write. The first of each line is its name, the others are habits. */
export const cellsAttributes: readonly string[] = [
  'label', 'title', 'caption',
  'items', 'values', 'data', 'array', 'cells', 'value', 'text', 'string', 'bits',
  'rows', 'lanes', 'grid', 'board', 'matrix',
  'index', 'indexes', 'indices', 'numbers', 'numbered', 'showIndex', 'header', 'headers',
  'columns', 'cols', 'perRow', 'perLine',
  'group', 'groups', 'groupSize', 'groupBy', 'chunk',
  'ring', 'circular', 'cyclic', 'wraps',
  'pointers', 'pointer', 'arrows', 'cursors', 'markers',
  'spans', 'span', 'brackets', 'ranges', 'windows', 'window', 'fields', 'regions',
  'mark', 'marks', 'marked', 'highlight', 'highlights', 'active', 'current', 'selected',
  'dim', 'dimmed', 'faded', 'faint', 'visited', 'discarded',
  'hatch', 'hatched', 'padding', 'unused', 'striped',
  'disabled',
  'onPress', 'onMark', 'onChange',
];

const fit = new RegExp(`^(?!.*${unfit})`, 'su');
const text = z.string().max(cellText).regex(fit);
const name = z.string().max(cellName).regex(fit);
const cell = z.union([z.tuple([text]), z.tuple([text, name]), z.tuple([text, name, paint])]);
const row = z.int().min(0).max(cellsRows - 1);
const at = z.int().min(0).max(cellsMost - 1);
const places = z.array(at).min(1).max(cellsMost).optional();

/** The fields of a cells item. Spread them into a strict object beside `tag` and `depth`. */
export const cellsFields = {
  label: z.string().trim().min(1).max(120).optional(),
  // A row and what it is called, which is empty for a row without a name.
  rows: z.array(z.tuple([name, z.array(cell).max(cellsMost)])).min(1).max(cellsRows),
  // The number over the first cell, or a name for each.
  index: z.union([z.int().min(-1e6).max(1e6), z.array(z.string().max(12).regex(fit)).min(1).max(cellsMost)]).optional(),
  reverse: z.literal(true).optional(),
  columns: z.int().min(1).max(16).optional(),
  group: z.int().min(2).max(64).optional(),
  ring: z.literal(true).optional(),
  // A pointer may stand one place before its row or one past it.
  pointers: z
    .array(z.union([z.tuple([row, z.int().min(-1).max(cellsMost), name]), z.tuple([row, z.int().min(-1).max(cellsMost), name, paint])]))
    .min(1)
    .max(cellsMarks)
    .optional(),
  spans: z
    .array(z.union([z.tuple([row, at, at, name]), z.tuple([row, at, at, name, paint])]))
    .min(1)
    .max(cellsMarks)
    .optional(),
  // Cells counted through all rows from 0, each list in order.
  mark: places,
  dim: places,
  hatch: places,
  press: z.literal(true).optional(),
  disabled: z.literal(true).optional(),
};

/** What stops cells from being drawn, or nothing. Its fields have passed `cellsFields`. */
export function checkCells(p: CellsItem): string | undefined {
  const lengths = p.rows.map(([, cells]) => cells.length);
  const total = lengths.reduce((sum, n) => sum + n, 0);
  if (total > cellsMost) return `cells: at most ${cellsMost} cells in all rows`;
  if (typeof p.index === 'object' && p.index.length > Math.max(...lengths)) return 'cells: index names more cells than a row has';
  if (p.reverse && typeof p.index !== 'number') return 'cells: reverse needs the number of the first cell';
  for (const [r, place] of p.pointers ?? [])
    if (r >= lengths.length || place > lengths[r]) return 'cells: a pointer is in a row, at most one place past its end';
  for (const [r, from, to] of p.spans ?? []) {
    if (r >= lengths.length || from >= lengths[r] || to >= lengths[r]) return 'cells: a span lies inside one row';
    if (from > to && !p.ring) return 'cells: a span runs forward, unless the cells are a ring';
  }
  for (const list of [p.mark, p.dim, p.hatch])
    if (list?.some((place, i) => place >= total || (i > 0 && place <= list[i - 1])))
      return 'cells: mark, dim and hatch are cells counted from 0, each once and in order';
  if (p.press && !total) return 'cells: there is no cell to press';
  return undefined;
}

/** A cell a person may press: one of them, counted through all rows from 0. */
export function acceptsCellsPress(p: CellsItem, place: number): boolean {
  return !!p.press && !p.disabled && Number.isInteger(place) && place >= 0 && place < p.rows.reduce((sum, [, cells]) => sum + cells.length, 0);
}

/**
 * Guest source: `(rest, children, handlers) => handler | undefined`. It turns
 * the props a model wrote into the fields above, and returns what the host
 * calls with the cell a person pressed, counted through all rows from 0. The
 * answer's own handler gets the place in the row, the row and what the cell
 * holds. It uses the guest's `word`, `list`, `color` and `read`.
 */
export const cellsGuest = /* @__PURE__ */ (() => String.raw`(rest,children,handlers)=>{${guestHabits}
  const fail=said=>{throw Error("cells: "+said)};
  // One line of words. What is longer than there is room for is cut.
  const say=(v,most)=>cut(String(read(v)).replace(/${unfit}+/gu," ").trim(),most);
  const numeric=v=>typeof v==="number"&&Number.isFinite(v)||typeof v==="string"&&/^\s*-?\d+(\.\d+)?\s*$/.test(read(v));
  // A whole number as people write one, or nothing.
  const whole=v=>numeric(v)?Math.round(Number(v)):undefined;
  const tones=new Map(${pairs(tones)});
  const looks=new Map(${pairs(looks)});
  const low=v=>typeof v==="string"?read(v).trim().toLowerCase():"";
  // A paint by any of its names, or nothing for a word that is none.
  const paint=v=>{
    const p=color(tones.get(low(v))??low(v));
    return ${jsLiteral(paints)}.includes(p)||/^#[0-9a-f]{6}$/.test(p)?p:undefined;
  };
  title();
  let given=take("rows","lanes","grid","board","matrix");
  let items=take("items","values","data","array","cells","value","text","string","bits");
  // {ready && list} is no list where it is not ready.
  if(given===false)given=null;
  if(items===false)items=[];
  // Words between the tags are the cells where no prop names them.
  if(given==null&&items==null){
    const words=[];
    const walk=n=>{if(Array.isArray(n))n.forEach(v=>walk(v));else if(plain(n))words.push(n)};
    walk(children);
    if(words.length)items=words.length===1?words[0]:words;
  }
  children.length=0;
  // Each character of a text is a cell. A space would look like an empty one.
  const split=v=>Array.from(String(read(v)),c=>c===" "?"\u2423":c);
  const cellsOf=(v,what)=>Array.isArray(v)?v:plain(v)?split(v):fail(what+" must be a list of values, or a text to split into characters");
  if(record(given))given=Object.keys(given).map(key=>[key.slice(1),given[key]]);
  else if(given!=null){
    if(!Array.isArray(given))fail("rows must be a list of [name, items]");
    // A list of plain values is one row.
    if(given.every(v=>typeof v==="number"||typeof v==="string"&&v.length<2))given=[["",given]];
    else given=given.map(row=>{
      if(record(row))return [field(row,"name","label","title","key")??"",field(row,"items","values","cells","data")??[]];
      // [name, items]: a name, then a list or a text of several characters.
      if(Array.isArray(row)&&row.length===2&&plain(row[0])&&(Array.isArray(row[1])||record(row[1])||typeof row[1]==="string"&&row[1].length>1))return row;
      return ["",row];
    });
  }else{
    if(items==null)items=[];
    // A list of lists of numbers is a grid, one row to a list.
    const grid=Array.isArray(items)&&items.length>0&&items.every(v=>Array.isArray(v))&&items.some(row=>row.length>3||typeof row[1]==="number"||Array.isArray(row[0]));
    given=grid?items.map(row=>["",row]):[["",items]];
  }
  if(given.length>${cellsRows})fail("holds up to ${cellsRows} rows, and this has "+given.length+". Show fewer, or join some");
  const lists=given.map(([,cells],r)=>cellsOf(cells,given.length>1?"the items of row "+(r+1):"items"));
  const total=lists.reduce((sum,cells)=>sum+cells.length,0);
  if(total>${cellsMost})fail("holds up to ${cellsMost} cells, and this has "+total+". Show a part of them");
  const mark=[],dim=[],hatch=[],into={mark,dim,hatch};
  // A paint, or a word that says how to draw the cell.
  const kind=v=>paint(v)!==undefined||looks.has(low(v));
  let count=0;
  // What each cell holds, whole, which is what a press gives the answer.
  const held=[];
  // A pointer, a span or a mark finds its row by the whole name. Only what is drawn is cut.
  const names=given.map(([name])=>plain(name)?say(name,Infinity):"");
  const called=cuts(names,${cellName});
  const rows=given.map((_,r)=>[called[r],lists[r].map(entry=>{
    let value=entry,tint,caption;
    if(Array.isArray(entry))[value,tint,caption]=entry;
    else if(record(entry)){
      value=field(entry,"value","text","label","name","v");
      tint=field(entry,"paint","color","tone","fill","status","state");
      caption=field(entry,"caption","note","detail","sub");
    }
    if(value!=null&&!plain(value)&&typeof value!=="boolean")fail("a cell is a text or a number, or [value, paint, caption], and not a list or a record");
    // The caption first and the paint after it. A caption alone stays one, whatever it says.
    if(tint!=null&&!kind(tint)&&kind(caption))[tint,caption]=[caption,tint];
    const look=looks.get(low(tint));
    if(look)into[look].push(count);
    // Words where a paint goes say more about the cell.
    else if(paint(tint)===undefined&&caption==null&&plain(tint))caption=tint;
    count++;
    held.push(value==null?"":say(value,Infinity));
    const said=value==null?"":say(value,${cellText}),below=plain(caption)?say(caption,${cellName}):"",p=paint(tint);
    return p?[said,below,p]:below?[said,below]:[said];
  })]);
  rest.rows=rows;
  const starts=[];
  let sum=0;
  for(const [,cells] of rows){starts.push(sum);sum+=cells.length}
  const longest=Math.max(0,...rows.map(row=>row[1].length));
  // A row by its place or its name, which may be a number past the last place. Without one it is the first.
  const rowOf=v=>{
    const at=v==null?0:placeOf(names,v);
    return at<0?placeOf(names,v,true):at;
  };
  // A row where the paint goes, for a pointer or a span with no paint.
  const rowIn=(tint,row)=>row==null&&tint!=null&&paint(tint)===undefined&&placeOf(names,tint)>=0?tint:row;
  // The entries of a prop: a list of them, one written without the list around it, or a record of places by name.
  const each=(v,what,lone,...keys)=>{
    if(v==null||v===false)return [];
    if(record(v))return keys.some(key=>field(v,key)!==undefined)?[v]:Object.keys(v).map(key=>{
      // The name goes after the places, where an entry has it.
      const entry=[].concat(v[key]);
      let k=0;
      while(k<entry.length&&numeric(entry[k]))k++;
      entry.splice(k,0,key.slice(1));
      return entry;
    });
    if(numeric(v))return [[v]];
    const all=list(v,what);
    return all.length&&!all.some(e=>Array.isArray(e)||record(e))&&lone(all)?[all]:all;
  };
  const pointers=each(take("pointers","pointer","arrows","cursors","markers"),"pointers",all=>all.some(e=>typeof e==="string"&&!numeric(e)),"at","position","name","label").flatMap(e=>{
    let [place,name,tint,row]=Array.isArray(e)?e:record(e)?[field(e,"at","position","index"),field(e,"name","label","text"),field(e,"paint","color","tone"),field(e,"row","lane")]:[e];
    // The name first and its place after it.
    if(!numeric(place)&&numeric(name))[place,name]=[name,place];
    row=rowOf(rowIn(tint,row));
    place=whole(place);
    // One that points at nothing yet, or far outside its row, is not drawn. One place past either end is.
    if(place===undefined||row<0||place<-1||place>rows[row][1].length)return [];
    const pointer=[row,place,plain(name)?say(name,${cellName}):""],p=paint(tint);
    if(p)pointer.push(p);
    return [pointer];
  });
  if(pointers.length>${cellsMarks})fail("holds up to ${cellsMarks} pointers, and this has "+pointers.length+". Mark cells instead: mark={[2, 5]}");
  if(pointers.length)rest.pointers=pointers;
  if(take("ring","circular","cyclic","wraps")===true)rest.ring=true;
  const spans=each(take("spans","span","brackets","ranges","windows","window","fields","regions"),"spans",()=>true,"from","to","start","end","name","label").flatMap(e=>{
    let [from,to,name,tint,row]=Array.isArray(e)?e:record(e)?[field(e,"from","start","at"),field(e,"to","end"),field(e,"name","label","text"),field(e,"paint","color","tone"),field(e,"row","lane")]:[e];
    // The name first and its ends after it, or one cell and its name.
    if(!numeric(from)&&numeric(to)&&numeric(name))[from,to,name]=[to,name,from];
    else if(numeric(from)&&!numeric(to)&&plain(to)&&!numeric(name))[to,name,tint,row]=[from,to,name,tint];
    row=rowOf(rowIn(tint,row));
    from=whole(from);
    to=whole(to??from);
    if(from===undefined||to===undefined||row<0)return [];
    const last=rows[row][1].length-1;
    if(last<0)return [];
    // Around the end of a ring a span runs from a later cell to an earlier one.
    if(!(rest.ring&&from>to&&from<=last&&to>=0)){
      // Elsewhere the two were swapped. What is outside the row is cut off.
      if(from>to)[from,to]=[to,from];
      from=Math.max(0,from);
      to=Math.min(last,to);
      if(from>to)return [];
    }
    const span=[row,from,to,plain(name)?say(name,${cellName}):""],p=paint(tint);
    if(p)span.push(p);
    return [span];
  });
  if(spans.length>${cellsMarks})fail("holds up to ${cellsMarks} spans, and this has "+spans.length+". Paint the cells instead: [value, paint]");
  if(spans.length)rest.spans=spans;
  // A place or [from, to], which count on through the rows, or with a row after them [place, row name] or
  // [from, to, row]. The row may also come first, as it does in rows, and alone it is all of it. A record has
  // such places by the name of their row. A place that no cell has marks none,
  // so that a count can run past the end. A word that is neither a place nor a row is said to be none.
  const places=(v,cells,what)=>{
    const words=e=>typeof e==="string"&&read(e).trim()!==""&&!numeric(e);
    const quoted=e=>JSON.stringify(read(e).slice(0,40));
    // Places in one row by its name: { B: [1, 2] } or ["B", [1, 2]].
    const along=(row,at)=>{for(const e of [].concat(at))add([...(Array.isArray(e)?[e[0],e[1]??e[0]]:[e,e]),row])};
    const add=e=>{
      let [from,to,row]=Array.isArray(e)?e:record(e)?[field(e,"at","from","start","position","index","place"),field(e,"to","end"),field(e,"row","lane")]:[e];
      // The name of a row can be a number too, as in [1, "7"] or ["7", 1].
      const named=(name,at)=>typeof name==="string"&&typeof at==="number"&&row==null&&names.includes(read(name).trim());
      if(words(from)&&placeOf(names,from)>=0&&!words(row)||named(from,to)){
        if(Array.isArray(to))return along(from,to);
        // A place that is not known yet is nowhere, and not the whole row.
        [from,to,row]=Array.isArray(e)&&e.length>1?[to,row,from]:[0,sum,from];
      }else if(row==null&&words(to)||named(to,from))[to,row]=[undefined,to];
      if(words(from))fail(what+" takes places counted from 0, and "+quoted(from)+" is not one. Write "+what+"={[2]}, or "+what+"={[[2, 2, 1]]} for a cell of the second row");
      const at=row==null?0:rowOf(row);
      // A row counted past the last one is not there, as for a place. One that is named should be, until a control takes it away.
      if(at<0&&words(row)&&!handlers.begun)fail(what+" has "+quoted(row)+" for a row, and there is none of that name. "+(names.some(Boolean)?"The rows are "+names.map(name=>JSON.stringify(cut(name,120))).join(", "):"Write the number of the row, from 0"));
      from=whole(from);
      to=whole(to??from);
      if(from===undefined||to===undefined||at<0)return;
      if(from>to)[from,to]=[to,from];
      const last=row==null?sum:rows[at][1].length;
      for(let i=Math.max(0,from);i<Math.min(last,to+1);i++)cells.push(starts[at]+i);
    };
    if(record(v)&&field(v,"at","from","start","position","index","place")===undefined)
      for(const key of Object.keys(v))along(key.slice(1),v[key]);
    // One entry without the list around it: [2, "B"], [2, 4, "B"], ["B", 2].
    else if(Array.isArray(v)&&v.length>1&&v.length<4&&(words(v[v.length-1])&&v.slice(0,-1).every(numeric)||words(v[0])&&v.slice(1).every(numeric)))add(v);
    else for(const e of Array.isArray(v)?v:[v])add(e);
    return [...new Set(cells)].sort((a,b)=>a-b);
  };
  const marked=places(take("mark","marks","marked","highlight","highlights","active","current","selected"),mark,"mark");
  const dimmed=places(take("dim","dimmed","faded","faint","visited","discarded"),dim,"dim");
  const hatched=places(take("hatch","hatched","padding","unused","striped"),hatch,"hatch");
  if(marked.length)rest.mark=marked;
  if(dimmed.length)rest.dim=dimmed;
  if(hatched.length)rest.hatch=hatched;
  let index=take("index","indexes","indices","numbers","numbered","showIndex","header","headers");
  let columns=take("columns","cols","perRow","perLine");
  // Names where the count of columns goes name them, and there are as many columns.
  if(Array.isArray(columns)){if(index==null)index=columns;columns=columns.length}
  if(Array.isArray(index)){
    const over=index.slice(0,longest).map(v=>plain(v)?say(v,12):"");
    if(over.some(v=>v))rest.index=over;
  }else if(typeof index==="string"&&!numeric(index)){
    const way=low(index);
    // Bits count down to 0 at the right.
    if(["reverse","reversed","msb","desc","descending","down","right","bits"].includes(way)){rest.index=Math.max(0,longest-1);rest.reverse=true}
    else if(!["","false","off","no","none","hidden"].includes(way))rest.index=/^(1|one)\b/.test(way)?1:0;
  }else if(index!=null&&index!==false){
    const first=index===true?0:whole(index);
    if(first!==undefined)rest.index=Math.max(-1e6,Math.min(1e6,first));
  }
  const wide=whole(columns);
  if(wide>16){
    // A single row given its own length as a width can wrap without changing a grid.
    if(rows.length!==1||Number(columns)!==longest)fail("columns is at most 16, not "+wide+". Leave it out, and the cells wrap where they must");
  }else if(wide>=1)rest.columns=wide;
  const group=whole(take("group","groups","groupSize","groupBy","chunk"));
  if(group>=2&&group<=64)rest.group=group;
  const still=take("disabled");
  if(still===true||still==="true"||still===1)rest.disabled=true;
  const press=handlers.onPress??handlers.onMark??handlers.onChange;
  if(press!==undefined&&typeof press!=="function")fail("onPress must be a function");
  if(!press||!count)return;
  rest.press=true;
  return place=>{
    if(!Number.isInteger(place)||place<0||place>=count)return;
    let row=0;
    while(row<rows.length-1&&place>=starts[row+1])row++;
    return press(place-starts[row],row,held[place]);
  };
}`)();
