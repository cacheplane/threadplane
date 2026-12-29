import * as z from 'zod';
import type { DistributionItem } from '../view/distribution.js';
import { guestHabits } from './habits.js';

export const distributionAttributes = [
  'label', 'title', 'caption', 'kind', 'values', 'samples', 'width', 'binWidth', 'start', 'binStart',
];

// Millionths keep 0.3 on the right side of a bin boundary of 3 × 0.1.
// Even the outer fences of a box plot stay within the safe integer range.
const amount = z.number().min(-1e8).max(1e8);
const exact = (x: number) => Math.round(x * 1e6) / 1e6 === x;
export const distributionFields = {
  label: z.string().trim().min(1).max(120),
  kind: z.enum(['histogram', 'box']),
  samples: z.array(amount.refine(exact)).min(1).max(128),
  binWidth: amount.positive().refine(exact).optional(),
  binStart: amount.refine(exact).optional(),
};

export function checkDistribution({ kind, samples, binWidth, binStart }: DistributionItem) {
  if (kind === 'box' && (binStart !== undefined || binWidth !== undefined))
    return 'distribution: width and start apply only to histograms';
  const min = Math.min(...samples);
  const from = binStart ?? min;
  if (from > min) return 'distribution: start must include the smallest observation';
  if (binWidth !== undefined &&
      Math.round(Math.max(...samples) * 1e6) - Math.round(from * 1e6) >= 24 * Math.round(binWidth * 1e6))
    return 'distribution: choose a width that fits all observations in 24 bins';
  return undefined;
}

export const distributionGuest = /* @__PURE__ */ (() => `(rest,children)=>{${guestHabits}
  const values=list(take("values","samples"),"observations");
  if(!values.length)return null;
  if(values.length>128)throw Error("distribution: use up to 128 observations");
  title();
  if(!rest.label)throw Error("distribution: give the measured quantity as label");
  const amount=v=>{
    const x=plain(v)&&String(read(v)).trim()?Number(v):NaN;
    const rounded=Math.round(x*1e6)/1e6;
    if(!Number.isFinite(x)||Math.abs(x)>1e8||Math.abs(rounded-x)>Number.EPSILON*Math.abs(x))
      throw Error("distribution: use numbers from -100000000 to 100000000 with up to six decimal places");
    return rounded;
  };
  const samples=rest.samples=values.map(amount);
  const kind=rest.kind=take("kind")??"histogram";
  if(kind!=="box"&&kind!=="histogram")throw Error("distribution: kind must be histogram or box");
  const width=take("width","binWidth"),start=take("start","binStart");
  if(kind==="box"&&(width!=null||start!=null))throw Error("distribution: width and start apply only to histograms");
  const min=Math.min(...samples);
  if(start!=null){
    rest.binStart=amount(start);
    if(rest.binStart>min)throw Error("distribution: start must include the smallest observation");
  }
  if(width!=null){
    rest.binWidth=amount(width);
    if(rest.binWidth<=0)throw Error("distribution: width must be positive");
    if(Math.round(Math.max(...samples)*1e6)-Math.round((rest.binStart??min)*1e6)>=24*Math.round(rest.binWidth*1e6))
      throw Error("distribution: choose a width that fits all observations in 24 bins");
  }
}`)();
