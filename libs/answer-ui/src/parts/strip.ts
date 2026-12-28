import * as z from 'zod';
import type { StripItem } from '../view/strip.js';
import { guestHabits } from './habits.js';

export const stripAttributes = [
  'label', 'title', 'caption', 'fractions', 'rows', 'numerator', 'filled', 'denominator', 'total',
];
const maxRows = 24;
const maxDenominator = 10_000;
export const stripFields = {
  label: z.string().trim().min(1).max(120).optional(),
  fractions: z.array(z.tuple([
    z.string().max(60), z.int().min(0).max(4 * maxDenominator), z.int().min(1).max(maxDenominator),
  ])).min(1).max(maxRows),
};
export function checkStrip(p: StripItem) {
  if (p.fractions.some(([, n, d]) => n > 4 * d)) return 'strip: show at most four wholes';
  return undefined;
}

// Keep the original denominator. Reducing a fraction would hide the
// difference between two ways to divide the same whole.
export const stripGuest = /* @__PURE__ */ (() => `(rest,children)=>{${guestHabits}
  title();
  const rows=take("fractions","rows");
  const n=take("numerator","filled"),d=take("denominator","total");
  const all=rows==null?[["",n,d]]:list(rows,"fractions").filter(x=>x!=null&&x!==false);
  if(!all.length)return null;
  if(all.length>${maxRows})throw Error("strip: compare up to ${maxRows} fractions");
  const integer=v=>plain(v)&&String(v).trim()?Number(read(v)):NaN;
  rest.fractions=all.map(row=>{
    if(!Array.isArray(row)||row.length<2||row.length>3)throw Error("strip: expected [name, numerator, denominator]");
    const [name,a,b]=row.length===2?["",...row]:row;
    const top=integer(a),bottom=integer(b);
    if(!Number.isInteger(bottom)||bottom<1||bottom>${maxDenominator}||!Number.isInteger(top)||top<0||top>4*bottom)
      throw Error("strip: divide into 1 to ${maxDenominator} equal pieces and fill up to four wholes with whole pieces");
    return [plain(name)?cut(String(name).trim(),60):"",top,bottom];
  });
}`)();
