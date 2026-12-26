import * as z from 'zod';
import type { FormulaItem } from '../view/formula.js';

/** The most lines in one formula, and the most characters on a line. */
export const formulaMost = 12;
export const formulaLongest = 400;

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
export const formulaGuest = /* @__PURE__ */ (() => `(rest,children)=>{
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
  if(!lines.length)throw Error("formula: value needs a formula");
  if(lines.length>${formulaMost})throw Error("formula: lines holds at most ${formulaMost} lines, not "+lines.length);
  const long=lines.findIndex(line=>line.length>${formulaLongest});
  if(long>=0)throw Error("formula: line "+(long+1)+" is longer than ${formulaLongest} characters");
  rest.lines=lines;
  const name=label==null||label===false?"":text(label,"label").replace(/\\s+/g," ").trim();
  if(name)rest.label=name.length>120?name.slice(0,119)+"\\u2026":name;
  // The nearest line. A place outside the formula is none.
  const at=mark==null||mark===false||mark===""?NaN:Math.round(Number(typeof mark==="string"?read(mark):mark));
  if(at>=0&&at<lines.length)rest.mark=at;
}`)();
