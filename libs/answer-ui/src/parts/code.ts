import * as z from 'zod';
import type { CodeItem } from '../view/code.js';
import { guestCut } from './habits.js';

// The language side of `code`: what a model may write, what its props become,
// and what a frame may hold. Nothing here touches a page.

/**
 * The most lines of a listing, and the most characters of all of them. One
 * line can be all of it: the page draws the beginning of a very long one and
 * says how much is left out, and Copy gives back the whole.
 */
export const codeLines = 80;
export const codeText = 48_000;
// Control characters, halves of a character, and the marks that turn the
// direction of text around, which can make code read as it does not run.
const unfit = String.raw`[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]`;

/** Every prop of the tag: its own, then the names models reach for instead. */
export const codeAttributes: readonly string[] = [
  'label',
  'language',
  'lines',
  'value',
  'mark',
  'add',
  'remove',
  'skip',
  'numbers',
  'notes',
  'annotations',
  'start',
  // Habits.
  'title',
  'filename',
  'fileName',
  'file',
  'caption',
  'lang',
  'code',
  'source',
  'text',
  'highlight',
  'highlights',
  'highlightLines',
  'marks',
  'added',
  'additions',
  'removed',
  'deletions',
  'skipped',
  'skipLines',
  'hide',
  'collapse',
  'lineNumbers',
  'showLineNumbers',
  'startLine',
  'firstLine',
];

const places = z.array(z.int().min(1).max(codeLines)).min(1).max(codeLines).optional();
/** The fields of a `code` item, beside its tag and depth. */
export const codeFields = {
  label: z.string().trim().min(1).max(120).optional(),
  language: z.string().trim().min(1).max(24).optional(),
  lines: z
    .array(z.string().max(codeText).regex(new RegExp(`^(?!.*${unfit})`, 'su')))
    .max(codeLines),
  mark: places,
  add: places,
  remove: places,
  skip: places,
  numbers: z.boolean().optional(),
  notes: z.array(z.tuple([z.int().min(1).max(codeLines), z.string().trim().min(1).max(180)
    .regex(new RegExp(`^(?!.*${unfit})`, 'su'))])).min(1).max(codeLines).optional(),
  start: z.int().min(0).max(999_999).optional(),
};

/** What the shape cannot say: lines that are there, each named once. */
export function checkCode(p: CodeItem): string | undefined {
  if (p.lines.reduce((n, line) => n + line.length, 0) > codeText) return `code holds up to ${codeText} characters in all`;
  for (const key of ['mark', 'add', 'remove', 'skip'] as const) {
    const list = p[key];
    if (list?.some((n, i) => n > p.lines.length || (i > 0 && n <= list[i - 1])))
      return `code ${key} must name lines from 1 to ${p.lines.length}, each once and in order`;
  }
  if (p.add?.some((n) => p.remove?.includes(n))) return 'code add and remove name the same line';
  if (p.notes?.some(([n], i, all) => n > p.lines.length || (i > 0 && n <= all[i - 1][0])))
    return 'code notes must name existing lines once and in order';
  return undefined;
}

/**
 * Runs in the guest, as `shape.code`. It leaves in `rest` the fields above
 * and takes the children, which are the code where no prop holds it.
 */
export const codeGuest = /* @__PURE__ */ (() => String.raw`(rest,children)=>{${guestCut}
  // The first of these names that was written. The others are habits and go.
  const take=(...names)=>{
    let found;
    for(const name of names){
      if(found===undefined&&rest[name]!=null)found=rest[name];
      delete rest[name];
    }
    return found;
  };
  const text=(v,what)=>{
    if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("code "+what+" must be text");
    return String(v);
  };
  const label=take("label","title","filename","fileName","file","caption");
  const name=label==null||label===false?"":text(label,"label").trim();
  if(name)rest.label=cut(name,120);
  const language=take("language","lang");
  const called=language==null?"":text(language,"language").trim();
  // Longer than any name of a language: leave it out, the code is what matters.
  if(called&&called.length<=24)rest.language=called;
  let from=take("lines","value","code","source","text");
  // One text is like a file: the breaks around it and its common indent are
  // those of the answer, not of the code.
  let one=false;
  if(from===false)from=[];
  if(from===undefined){
    const flat=[];
    let listed=false;
    const walk=nodes=>{for(const n of nodes){if(Array.isArray(n)){listed=true;walk(n)}else if(n!=null&&typeof n!=="boolean")flat.push(text(n,"children"))}};
    walk(children);
    from=listed?flat:flat.length?[flat.join("")]:[];
    one=!listed;
  // {fixed && "return x"} is no line where it is not fixed.
  }else if(Array.isArray(from))from=from.filter(v=>v!==null&&v!==false).map(v=>text(v,"lines"));
  else{from=[text(from,"value")];one=true}
  children.length=0;
  let lines=[];
  for(const entry of from){
    // The break a text in backticks begins with, and the one after the last line.
    const body=read(entry).replace(/^(?:\r\n|[\n\r])/,"").replace(/(?:\r\n|[\n\r])[ \t]*$/,"");
    for(const line of body.split(/\r\n|[\n\r\u2028\u2029]/))lines.push(line.replace(/\t/g,"  ").replace(/${unfit}/gu,"\ufffd").replace(/\s+$/,""));
  }
  if(one){
    if(lines.length===1&&!lines[0])lines=[];
    const indent=Math.min(...lines.filter(line=>line).map(line=>line.length-line.trimStart().length));
    if(indent>0&&indent<Infinity)lines=lines.map(line=>line.slice(indent));
  }
  // Nothing is cut off without a word: the reader would take the rest for all of it.
  if(lines.length>${codeLines})throw Error("code holds up to ${codeLines} lines and this has "+lines.length+": show the part that matters");
  const size=lines.reduce((n,line)=>n+line.length,0);
  if(size>${codeText})throw Error("code holds up to ${codeText} characters and this has "+size+": show the part that matters");
  rest.lines=lines;
  const first=take("start","startLine","firstLine");
  let start=first==null?1:Math.round(Number(read(first)));
  if(!(start>=0))start=1;
  start=Math.min(start,999999);
  if(start!==1)rest.start=start;
  const numbers=take("numbers","lineNumbers","showLineNumbers");
  if(numbers!=null)rest.numbers=!(numbers===false||numbers===0||/^(?:false|off|no|none|0)$/i.test(String(numbers)));
  // A number, a list of them, or "3-5, 8" as beside a fence in Markdown.
  const written=[];
  const places=(...names)=>{
    const all=[];
    const walk=v=>{
      if(Array.isArray(v))for(const x of v)walk(x);
      else if(typeof v==="number"&&Number.isFinite(v))all.push(Math.round(v));
      else if(typeof v==="string")for(const part of read(v).split(",")){
        const m=/^\s*(\d{1,7})\s*(?:[-\u2013]\s*(\d{1,7})\s*)?$/.exec(part);
        if(m)for(let n=+m[1];n<=Math.min(+(m[2]??m[1]),+m[1]+${codeLines});n++)all.push(n);
      }
    };
    walk(take(...names));
    written.push(...all);
    return all;
  };
  const marked=places("mark","highlight","highlights","highlightLines","marks");
  const added=places("add","added","additions");
  const removed=places("remove","removed","deletions");
  const skipped=places("skip","skipped","skipLines","hide","collapse");
  const notes=take("notes","annotations");
  const byLine=new Map();
  if(Array.isArray(notes))for(const pair of notes){
    if(!Array.isArray(pair)||pair.length!==2)continue;
    const line=typeof pair[0]==="string"&&/^\d{1,7}$/.test(read(pair[0]))?Number(pair[0]):pair[0];
    if(!Number.isInteger(line)||typeof pair[1]!=="string")continue;
    const note=read(pair[1]).replace(/${unfit}/gu," ").trim();
    if(!note)continue;
    written.push(line);
    byLine.set(line,cut(note,180));
  }
  // Every line that was written counts, from the first number on, also one
  // that is new or left out: the lines as the answer has them, and not the
  // numbers a difference shows. All props of a listing count the same way:
  // from one only where more of their numbers are lines that way.
  const fits=from=>written.filter(n=>n>=from&&n<from+lines.length).length;
  const base=fits(1)>fits(start)?1:start;
  const lined=all=>[...new Set(all.map(n=>n-base+1).filter(n=>n>=1&&n<=lines.length))].sort((a,b)=>a-b);
  const mark=lined(marked);
  const explained=lined([...byLine.keys()]);
  if(explained.length)rest.notes=explained.map(n=>[n,byLine.get(n+base-1)]);
  const add=lined(added);
  // A line is new or gone, not both.
  const remove=lined(removed).filter(n=>!add.includes(n));
  if(mark.length)rest.mark=mark;
  if(add.length)rest.add=add;
  if(remove.length)rest.remove=remove;
  // A line that says something is not left out.
  const skip=lined(skipped).filter(n=>!mark.includes(n)&&!add.includes(n)&&!remove.includes(n)&&!explained.includes(n));
  if(skip.length)rest.skip=skip;
}`)();
