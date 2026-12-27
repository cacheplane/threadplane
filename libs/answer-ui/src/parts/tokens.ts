import * as z from 'zod';
import type { TokensItem } from '../view/tokens.js';
import { jsLiteral } from '../js-literal.js';
import { guestCut } from './habits.js';

// The language side of `tokens`: what a model may write, what its props
// become, and what a frame may hold. Nothing here touches a page.

/**
 * The most parts, and the most characters of a part, of all the parts together
 * and of a meaning. The filler between the parts that matter is often long, as
 * in a line of a log, so a part has room for it. The strip wraps. What is
 * longer ends in an ellipsis there, and the longest parts give way first.
 */
export const tokenParts = 40;
export const tokenText = 600;
export const tokenString = 2400;
export const tokenMeaning = 480;
// Line breaks, control characters and halves of a character, as in a text field.
const unfit = String.raw`[\p{Cc}\p{Cs}\u2028\u2029]`;
const paints = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'] as const;
/** Other words for the four colors that mean something. */
const tones = {
  good: 'success ok positive green',
  warn: 'warning caution amber yellow orange',
  bad: 'danger error negative red critical',
  info: 'note blue neutral',
};

/** Every prop of the tag: its own, then the names models reach for instead. */
export const tokensAttributes: readonly string[] = [
  'label',
  'parts',
  'mark',
  'onMark',
  // Habits.
  'title',
  'name',
  'caption',
  'items',
  'segments',
  'pieces',
  'tokens',
  'current',
  'active',
  'selected',
  'onChange',
];

const fit = new RegExp(`^(?!.*${unfit})`, 'su');
const text = z.string().max(tokenText).regex(fit);
const meaning = z.string().max(tokenMeaning).regex(fit);
const paint = z.union([
  z.enum(paints),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);
/** The fields of a `tokens` item, beside its tag and depth. */
export const tokensFields = {
  label: z.string().trim().min(1).max(120).optional(),
  parts: z
    .array(z.union([z.tuple([text, meaning]), z.tuple([text, meaning, paint])]))
    .max(tokenParts),
  mark: z
    .int()
    .min(0)
    .max(tokenParts - 1)
    .optional(),
  scrub: z.literal(true).optional(),
};

/** What the shape cannot say: the length of the whole string, and that the mark is one of the parts. */
export function checkTokens(p: TokensItem): string | undefined {
  if (p.parts.reduce((n, [text]) => n + text.length, 0) > tokenString)
    return 'tokens parts hold up to ' + tokenString + ' characters in all';
  if (p.mark !== undefined && p.mark >= p.parts.length)
    return 'tokens mark must be the place of a part, from 0';
  if (p.scrub && p.mark === undefined) return 'tokens with onMark needs a mark';
  return undefined;
}

/**
 * Runs in the guest, as `shape.tokens`. It leaves in `rest` the fields above
 * and gives back what the host calls with the place of the part a person
 * chose, or nothing where the mark cannot move.
 */
export const tokensGuest = /* @__PURE__ */ (() => String.raw`(rest,children,handlers)=>{${guestCut}
  // The first of these names that was written. The others are habits and go.
  const take=(...names)=>{
    let found;
    for(const name of names){
      if(found===undefined&&rest[name]!=null)found=rest[name];
      delete rest[name];
    }
    return found;
  };
  // One line of text. A number is written out, and nothing is none.
  const text=(v,what)=>{
    if(v==null)return "";
    if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("tokens "+what+" must be text");
    return read(String(v)).replace(/${unfit}+/gu," ");
  };
  // Parts are a prop. Words between the tags have no meanings to show.
  children.length=0;
  const label=text(take("label","title","name","caption"),"label").trim();
  if(label)rest.label=cut(label,120);
  const given=take("parts","items","segments","pieces","tokens");
  if(!Array.isArray(given))throw Error("tokens needs parts, a list of [text, meaning]");
  if(given.length>${tokenParts})throw Error("tokens holds up to ${tokenParts} parts and this has "+given.length+": join some or show fewer");
  const tones=new Map(${jsLiteral(
    Object.entries(tones).flatMap(([tone, words]) => words.split(' ').map((word) => [word, tone]))
  )});
  const paints=${jsLiteral(paints)};
  // A color the page has, or the answer's own. Any other word is no color.
  const paint=v=>{
    if(typeof v!=="string")return;
    v=color(v);
    if(/^#[0-9a-f]{6}$/.test(v))return v;
    v=v.trim().toLowerCase();
    v=tones.get(v)??v;
    return paints.includes(v)?v:undefined;
  };
  const parts=given.map((part,i)=>{
    let said=part,means,tint;
    if(Array.isArray(part))[said,means,tint]=part;
    // A record's fields carry a dollar sign.
    else if(part!==null&&typeof part==="object"){
      said=part.$text??part.$token??part.$part??part.$value;
      means=part.$meaning??part.$means??part.$description??part.$label;
      tint=part.$paint??part.$tone??part.$color;
    }
    said=text(said,"part "+(i+1));
    means=cut(text(means,"meaning "+(i+1)).trim(),${tokenMeaning});
    tint=paint(tint);
    return tint?[said,means,tint]:[said,means];
  });
  // What a part may take of the room for all of them, which the short ones leave to the long ones.
  let most=${tokenText},room=${tokenString};
  parts.map(([said])=>said.length).sort((a,b)=>a-b).forEach((size,i)=>{
    const fair=Math.floor(room/(parts.length-i));
    if(size>fair)most=Math.min(most,fair);
    room-=Math.min(size,most);
  });
  rest.parts=parts.map(([said,...more])=>[cut(said,most),...more]);
  let mark=take("mark","current","active","selected");
  const move=handlers.onMark??handlers.onChange;
  if(move!==undefined&&typeof move!=="function")throw Error("tokens onMark must be a function");
  // A part by its own text, which is whole here, as well as by its place. The
  // spaces around it and its case count only where two parts differ in them.
  const named=typeof mark!=="string"||!mark.trim()?-1:[v=>v,v=>v.trim(),v=>v.trim().toLowerCase()].map(as=>parts.findIndex(([said])=>as(said)===as(text(mark,"mark")))).find(at=>at>=0)??-1;
  if(named>=0)mark=named;
  // A word that is no part is no place either.
  else if(typeof mark==="string"&&!/^\s*-?\d+(?:\.\d+)?\s*$/.test(read(mark)))mark=-1;
  // Where the mark can move it starts on the first part that has a meaning.
  else if(mark==null||typeof mark==="boolean")mark=move?Math.max(0,parts.findIndex(([,means])=>means)):-1;
  mark=Math.round(Number(mark));
  if(move&&parts.length){
    rest.mark=Math.min(parts.length-1,Math.max(0,mark||0));
    rest.scrub=true;
    return move;
  }
  // A place outside the parts is none.
  if(mark>=0&&mark<parts.length)rest.mark=mark;
}`)();
