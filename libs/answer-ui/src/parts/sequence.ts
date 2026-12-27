import * as z from 'zod';
import type { SequenceItem } from '../view/sequence.js';
import { jsLiteral } from '../js-literal.js';
import { guestHabits } from './habits.js';

// <sequence label actors messages mark onMark />
// Who says what to whom, in order: a handshake, a login, a radio exchange,
// a request on its way through the services.

/** What a model may write on a sequence, with the names it reaches for. */
export const sequenceAttributes: readonly string[] = [
  'label',
  'title',
  'caption',
  'actors',
  'participants',
  'lifelines',
  'lanes',
  'messages',
  'steps',
  'events',
  'calls',
  'mark',
  'current',
  'active',
  'step',
  'onMark',
];

const lane = z.number().int().min(0).max(5);
/** The fields a sequence adds to an item. Its `label`, `mark` and `scrub` are the ones a chart has. */
export const sequenceFields = {
  actors: z.array(z.string().min(1).max(40)).min(1).max(6).optional(),
  messages: z
    .array(
      z.tuple([lane, lane, z.string().max(240), z.enum(['', 'reply', 'note'])])
    )
    .max(32)
    .optional(),
};

/** What is wrong with a sequence that has the right fields, in words for the model. */
export function checkSequence(p: Partial<SequenceItem>): string | undefined {
  const { actors, messages, mark, scrub } = p;
  if (!actors?.length) return 'sequence actors: expected 1 to 6 names';
  if (!messages) return 'sequence messages: expected a list';
  const missing = messages.findIndex(
    ([from, to]) => from >= actors.length || to >= actors.length
  );
  if (missing >= 0)
    return `sequence messages[${missing}]: there are ${actors.length} actors, so the last position is ${actors.length - 1}`;
  if (mark !== undefined && mark >= messages.length)
    return `sequence mark: there are ${messages.length} messages, so the last position is ${messages.length - 1}`;
  if (scrub && mark === undefined)
    return 'sequence mark: a sequence that is stepped through has a mark';
  return undefined;
}

// Kinds by the words people use for them. Anything else is a call.
const kinds = {
  reply: 'reply return response dashed back answer ack',
  note: 'note comment aside remark',
};

/**
 * Turns the props of a sequence into the item. A message names its actors by
 * position, by name or by the id of a record. Without `actors`, they are the names the messages use,
 * in the order they first speak. A message from an actor that is not there is
 * refused, and names the message. With `onMark` the mark is always a message,
 * and the handler gets the position of the next one.
 */
export const sequenceGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  title();
  const told=take("messages","steps","events","calls"),raw=told===undefined?[]:told;
  if(!Array.isArray(raw))throw Error('sequence messages: expected a list of [from, to, text], like messages={[["Client","Server","Hello"]]}');
  if(raw.length>32)throw Error("sequence messages: "+raw.length+" messages are too many to read. Draw 32 or fewer");
  const parts=raw.map(message=>{
    if(record(message))return [field(message,"from","source"),field(message,"to","target"),field(message,"text","label","message"),field(message,"kind","type")];
    // An arrow written out: "Client -> Server: Hello", and "-->" for a reply.
    const arrow=typeof message==="string"?/^(.+?)\\s*(--?>>?|\u2192)\\s*(.+?)\\s*:\\s*(.*)$/.exec(read(message).trim()):null;
    if(arrow)return [arrow[1].trim(),arrow[3].trim(),arrow[4],arrow[2].startsWith("--")?"reply":""];
    return Array.isArray(message)?message:[];
  });
  let actors=take("actors","participants","lifelines","lanes");
  if(actors==null){
    // Nobody was named, so they are whoever speaks.
    actors=[];
    for(const part of parts)for(const who of part.slice(0,2))if(typeof who==="string"&&who.trim()&&!actors.includes(who.trim()))actors.push(who.trim());
  }
  if(told!==undefined&&!raw.length&&Array.isArray(actors)&&!actors.length)return null;
  if(!Array.isArray(actors)||!actors.length)throw Error('sequence actors: expected a list of 1 to 6 names, like actors={["Client","Server"]}');
  if(actors.length>6)throw Error("sequence actors: "+actors.length+" actors are too many to read side by side. Draw 6 or fewer");
  // Whole until all messages have found theirs. Only what is drawn is cut.
  const ids=[];
  const names=actors.map((actor,i)=>{
    if(record(actor)){ids[i]=field(actor,"id");actor=field(actor,"name","label","text","id")}
    const name=plain(actor)?String(actor).trim():"";
    if(!name)throw Error("sequence actors["+i+"]: expected a name");
    return name;
  });
  const count=names.length;
  const kinds=${jsLiteral(kinds)};
  const find=finder(ids,names,parts.flatMap(part=>part.slice(0,2)));
  rest.messages=parts.map((part,i)=>{
    const say=typeof part[3]==="string"?read(part[3]).toLowerCase().replace(/[^a-z]/g,""):"";
    let kind="";
    for(const name in kinds)if(say&&kinds[name].split(" ").includes(say))kind=name;
    // A note over one actor needs no second one.
    const ends=kind==="note"&&part[1]==null?[part[0],part[0]]:[part[0],part[1]];
    const [from,to]=ends.map(v=>{
      let at=find(v);
      // Someone the list left out speaks all the same, where there is room.
      if(at<0&&typeof v==="string"&&read(v).trim()&&!/^\\d+$/.test(read(v).trim())&&names.length<6)at=names.push(v.trim())-1;
      if(at<0)throw Error("sequence messages["+i+"]: "+(typeof v==="string"||typeof v==="number"?JSON.stringify(v):"an end")+" is not an actor. Write [from, to, text] and name an actor by its position, 0 to "+(count-1)+", or by its exact name. There is room for 6 actors");
      return at;
    });
    if(part[2]!=null&&!plain(part[2]))throw Error("sequence messages["+i+']: expected text for what is said, like [from, to, "Hello"]');
    return [from,to,part[2]==null?"":cut(String(part[2]).trim(),240),kind];
  });
  rest.actors=cuts(names,40);
  const steps=rest.messages.length;
  const mark=take("mark","current","active","step");
  const at=mark==null?NaN:Math.round(Number(read(mark)));
  const move=handlers&&handlers.onMark;
  if(move===undefined){
    // A place outside the sequence is none.
    if(at>=0&&at<steps)rest.mark=at;
    return;
  }
  if(typeof move!=="function")throw Error("sequence onMark: expected a function, like onMark={(i)=>setStep(i)}");
  if(!steps)return;
  rest.mark=Math.min(steps-1,Math.max(0,at||0));
  rest.scrub=true;
  return step=>move(step);
}`)();
