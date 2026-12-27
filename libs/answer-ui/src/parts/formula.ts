import * as z from 'zod';
import type { FormulaItem } from '../view/formula.js';
import { guestCut } from './habits.js';

/**
 * The most lines in one formula, and the most characters on a line. A longer
 * line ends in an ellipsis after one of its signs. Half of a fraction or of a
 * root would say something else, so a line without such a place is refused.
 */
export const formulaMost = 12;
export const formulaLongest = 1000;

/** Every prop a model may write on `formula`. The first of each line is its name, the others are habits. */
export const formulaAttributes: readonly string[] = [
  'label', 'title', 'caption',
  'value', 'text', 'expression', 'expr', 'formula', 'math', 'latex', 'tex',
  'lines', 'steps', 'rows',
  'mark', 'highlight', 'current', 'active', 'step',
];

/**
 * The field of a `formula` item that no other item has. It also takes `label`
 * and `mark`, which mean what they mean on a chart.
 */
export const formulaFields = {
  lines: z.array(z.string().min(1).max(formulaLongest)).min(1).max(formulaMost).optional(),
};

/** What keeps the formula from being drawn, or nothing. */
export function checkFormula(p: Partial<FormulaItem>): string | undefined {
  const { lines, mark } = p;
  if (!lines?.length) return 'formula: value needs a formula';
  if (mark !== undefined && !(Number.isInteger(mark) && mark >= 0 && mark < lines.length))
    return `formula: mark ${mark} is not one of the ${lines.length} lines`;
  return undefined;
}

/**
 * Runs in the guest, as `shape.formula`. It turns the props into the item and
 * returns nothing, because a formula is only read. Its children are its text,
 * so the guest must not visit them. The host reads the formula: here a line
 * is only made whole again and measured.
 */
export const formulaGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestCut}
  // The first name is the prop. The others are habits for it.
  const take=(...names)=>{let found;for(const name of names){if(found===undefined)found=rest[name];delete rest[name]}return found};
  const text=(v,what)=>{
    if(typeof v!=="string"&&typeof v!=="number")throw Error("formula: "+what+" must be text");
    // "\\times" in a string is a tab and "imes". Give the backslash back before the space around a line is cut.
    return String(read(v)).replace(/\\t(?=[a-zA-Z])/g,"\\\\t").replace(/\\f/g,"\\\\f").replace(/\\v/g,"\\\\v").replace(/\\x08/g,"\\\\b").replace(/\\r(?=[a-zA-Z])/g,"\\\\r");
  };
  const label=take("label","title","caption");
  let value=take("value","text","expression","expr","formula","math","latex","tex");
  let lines=take("lines","steps","rows");
  const mark=take("mark","highlight","current","active","step");
  // Blank where one was given, as while a reader clears the field it is made from, is no formula yet.
  const given=[lines,value,...children].some(v=>v!==undefined)||handlers?.begun;
  // So is {known && "x = 1"} where it is not known.
  if(lines===false||lines===0)lines=null;
  if(value===false)value=null;
  if(lines===undefined||lines===null){
    // Without a value the children are the formula.
    if(value===undefined||value===null){const flat=[];const walk=n=>{if(Array.isArray(n))n.forEach(walk);else if(n!=null&&typeof n!=="boolean")flat.push(text(n,"its text"))};walk(children);value=flat.join("")}
    // A line break, or the two backslashes of LaTeX, starts a new line. "\\neq" in a string is a line break and "eq".
    lines=text(value,"value").replace(/\\n(?=eq(?![a-z])|abla(?![a-z]))/g,"\\\\n").split(/\\r?\\n|\\\\\\\\(?![a-zA-Z])/);
  }else{
    if(!Array.isArray(lines))throw Error("formula: lines must be a list of formulas");
    lines=lines.filter(v=>v!=null&&v!==false&&v!==true).map((v,i)=>text(v,"line "+(i+1)));
  }
  lines=lines.map(line=>line.replace(/\\s+/g," ").trim()).filter(Boolean);
  if(!lines.length&&given)return null;
  if(!lines.length)throw Error("formula: value needs a formula");
  if(lines.length>${formulaMost})throw Error("formula: lines holds at most ${formulaMost} lines, not "+lines.length);
  const signs=/(?:(?<!\\\\)[-+=*<>,;&\u00b1\u00b7\u00d7\u2192\u21d2\u2212\u2248\u2260\u2264\u2265]|\\\\(?:cdot|times|pm|leq?|geq?|neq?|approx|equiv|sim|to|implies|iff|(?:long)?(?:right|Right)arrow|q?quad))$/;
  const opens=/^(?:\\\\(?:begin|left|lfloor|lceil|langle|lbrace|lvert)|\\\\?{|[([\u230a\u2308\u27e8])$/;
  const shuts=/^(?:\\\\(?:end|right|rfloor|rceil|rangle|rbrace|rvert)|\\\\?}|[)\\]\u230b\u2309\u27e9])$/;
  rest.lines=lines.map((line,i)=>{
    if(line.length<=${formulaLongest})return line;
    // The dollar signs around a formula are no part of it, and one of them alone would be.
    line=(/^(?:\\$\\$?|\\\\[([])(.*?)(?:\\$\\$?|\\\\[)\\]])$/.exec(line)?.[1]??line).trim();
    if(line.length<=${formulaLongest})return line;
    // The last place after a sign that is outside every bracket and every pair of bars.
    let depth=0,end=0,bar=false;
    for(const m of line.slice(0,${formulaLongest - 2}).matchAll(/\\\\[a-zA-Z]+|\\\\[^a-zA-Z]|[([{}\\])\u230a\u2308\u27e8\u230b\u2309\u27e9| ]|(?<![\\^_])[+=]/g)){
      const at=m[0];
      if(opens.test(at))depth++;
      else if(shuts.test(at))depth=Math.max(0,depth-1);
      else if(depth)continue;
      // A bar with another after it opens, and the next one closes. One alone stands between two things.
      else if(at==="|")bar=!bar&&line.indexOf("|",m.index+1)>0;
      else if(bar)continue;
      else if(at===" "){if(signs.test(line.slice(0,m.index)))end=m.index}
      // A sign without a space after it, which is all of the sign and no part of a number.
      else if((at==="+"||at==="=")&&/[^-+=<>~*/]/.test(line[m.index+1])&&!(at==="+"&&/\\d[eE]$/.test(line.slice(0,m.index))))end=m.index+1;
    }
    if(!end)throw Error("formula: line "+(i+1)+" is longer than ${formulaLongest} characters and cannot be cut without changing what it says. Write it on two lines");
    return line.slice(0,end)+" \u2026";
  });
  const name=label==null||label===false?"":text(label,"label").replace(/\\s+/g," ").trim();
  if(name)rest.label=cut(name,120);
  // The nearest line. A place outside the formula is none.
  const at=mark==null||mark===false||mark===""?NaN:Math.round(Number(typeof mark==="string"?read(mark):mark));
  if(at>=0&&at<lines.length)rest.mark=at;
}`)();
