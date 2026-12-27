import * as z from 'zod';
import type { PlayerItem } from '../view/player.js';
import { guestHabits } from './habits.js';

// <player label step count captions play loop onChange />
// The control that walks a step through something. The answer keeps the step
// in its state, and the host runs the clock while it plays.

/** The most steps one player walks, the most characters in a caption, and the limits of a step in milliseconds. */
export const playerMost = 200;
export const playerLongest = 240;
export const playerPace = [300, 10000] as const;

/** Every prop a model may write on `player`. The first of each line is its name, the others are habits. */
export const playerAttributes: readonly string[] = [
  'label', 'title', 'name',
  'step', 'value', 'index', 'current', 'at', 'mark', 'position',
  'count', 'total', 'steps', 'length', 'of', 'max',
  'captions', 'caption', 'texts', 'labels', 'descriptions', 'notes',
  'play', 'autoplay', 'autoPlay', 'interval', 'speed', 'delay', 'every',
  'loop', 'repeat', 'wrap',
  'disabled',
  'onChange', 'onMark', 'onStep',
];

/** The fields of a player item. Spread them into a strict object beside `tag` and `depth`. */
export const playerFields = {
  label: z.string().trim().min(1).max(120),
  step: z.number().int().min(0).max(playerMost - 1),
  count: z.number().int().min(1).max(playerMost),
  captions: z.array(z.string().max(playerLongest)).min(1).max(playerMost).optional(),
  play: z.number().int().min(playerPace[0]).max(playerPace[1]).optional(),
  loop: z.literal(true).optional(),
  // The reader walks the steps: there is no player without that.
  change: z.literal(true),
  disabled: z.literal(true).optional(),
};

/** What stops a player from being drawn, or nothing. Its fields have passed `playerFields`. */
export function checkPlayer(p: PlayerItem): string | undefined {
  if (p.step >= p.count) return `player step: there are ${p.count} steps, so the last is ${p.count - 1}`;
  if (p.captions && p.captions.length !== p.count)
    return `player captions: ${p.captions.length} captions for ${p.count} steps`;
  return undefined;
}

/** A step the reader may go to: a whole number from 0 to the last step. */
export const acceptsPlayerStep = (p: PlayerItem, step: number): boolean =>
  !!p.change && !p.disabled && Number.isInteger(step) && step >= 0 && step < p.count;

/**
 * Guest source: `(rest, children, handlers) => handler`. It turns the props a
 * model wrote into the fields above, and returns what the host calls with the
 * step the reader went to, alone or after a position as a chart code has it. A step outside the steps is the nearest one, and
 * captions are cut or filled to one for each step. Only a player with nothing
 * to walk, too much to walk or nobody to keep its step is refused.
 */
export const playerGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  const number=v=>typeof v==="number"?v:typeof v==="string"&&read(v).trim()!==""?Number(v):NaN;
  const text=v=>{
    if(record(v))v=field(v,"text","caption","label","title","description");
    return plain(v)?cut(String(read(v)).replace(/\\s+/g," ").trim(),${playerLongest}):"";
  };
  const label=take("label","title","name");
  rest.label=plain(label)&&String(label).trim()?cut(String(label).trim(),120):"Step";
  const at=number(take("step","value","index","current","at","mark","position"));
  let count=take("count","total","steps","length","of","max");
  let captions=take("captions","caption","texts","labels","descriptions","notes");
  let pace=take("play","autoplay","autoPlay");
  const every=take("interval","speed","delay","every");
  // autoplay with an interval beside it plays at that interval.
  if(pace==null||((pace===true||pace==="true")&&number(every)>0))pace=every;
  const loop=take("loop","repeat","wrap");
  const move=handlers.onChange??handlers.onMark??rest.onStep;
  delete rest.onStep;
  // steps={[...]} is what the steps say.
  if(Array.isArray(count)){if(captions==null)captions=count;count=undefined}
  const all=Array.isArray(captions)?captions.map(text):undefined;
  // {ready ? steps.length : null} is nothing to step through yet.
  if(!all&&(count===null||count===false))return null;
  let n=count==null?(all?all.length:NaN):Math.round(number(count));
  if(n!==n)throw Error("player count: expected the number of steps, like count={7}, or captions with one text for each step");
  // Where there is nothing to step through, as in an empty list, there is no player.
  if(n<1)return null;
  if(n>${playerMost})throw Error("player count: "+n+" steps are too many to step through. Walk ${playerMost} or fewer");
  if(typeof move!=="function")throw Error("player onChange: expected a function that keeps the step, like onChange={setStep}");
  rest.count=n;
  // The nearest step. The reader starts at the first.
  rest.step=Math.min(n-1,Math.max(0,Math.round(at)||0));
  // One text is what the current step says.
  const said=all??(captions==null||captions===false?undefined:Array.from({length:n},(_,i)=>i===rest.step?text(captions):""));
  if(said&&said.some(Boolean))rest.captions=Array.from({length:n},(_,i)=>said[i]??"");
  // Milliseconds a step. A number too small for that is seconds.
  let ms=pace===true||pace==="true"?1000:number(pace);
  if(ms>0&&ms<30)ms*=1000;
  if(ms>0)rest.play=Math.min(${playerPace[1]},Math.max(${playerPace[0]},Math.round(ms)));
  if(loop===true||loop==="true"||loop===1)rest.loop=true;
  const still=take("disabled");
  if(still===true||still==="true"||still===1)rest.disabled=true;
  rest.change=true;
  return (a,b)=>{
    const step=Number(b===undefined?a:b);
    if(Number.isInteger(step)&&step>=0&&step<n)return move(step);
  };
}`)();
