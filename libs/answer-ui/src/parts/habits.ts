import * as z from 'zod';

// What the parts of the language in this folder share. The guest text runs in
// QuickJS beside `word`, `list`, `color` and `read` of the JSX runtime, with
// `rest` as the props a model wrote.

/** A theme color by name, or the real color of a thing. */
export const paint = z.union([
  z.enum(['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);

/**
 * Guest helper. The ends of a runway as people name them: `27`, `"RWY 09L"`
 * or `"09L/27R"`. Each is its digits and its letter, which is `""` for none.
 * What is not written as one is left out, and whoever asks checks the number.
 */
export const guestRunways = `
  const endsOf=v=>(typeof v==="string"?read(v):typeof v==="number"?String(v):"").split(/[\\/\\-\\u2013]|\\band\\b/i)
    .map(end=>/^\\s*(?:runways?|rwys?|rw)?\\s*(\\d{1,2})\\s*([lcr])?\\s*$/i.exec(end)).filter(Boolean).map(m=>[m[1],(m[2]??"").toUpperCase()]);`;

/**
 * Guest helpers. `take` reads a prop under its name or a habit and removes
 * them all, so only the fields of the item stay. A record's fields carry a
 * dollar sign, as the compiler writes them. `placeOf` finds what a position,
 * a name or a position written as text points at, and -1 for nothing.
 * `plain` is true of a text or a number, which is all that words may be.
 */
export const guestHabits = `
  const take=(...keys)=>{let found;for(const key of keys){if(found==null)found=rest[key];delete rest[key]}return found};
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const field=(from,...keys)=>{for(const key of keys)if(Object.prototype.hasOwnProperty.call(from,"$"+key))return from["$"+key]};
  const placeOf=(names,v,named)=>{
    if(typeof v==="number"&&!named){v=Math.round(v);return v>=0&&v<names.length?v:-1}
    if(typeof v!=="string"&&typeof v!=="number")return -1;
    const text=String(read(v)).trim();
    let at=names.indexOf(text);
    if(at<0){const low=text.toLowerCase();at=names.findIndex(name=>name.toLowerCase()===low)}
    if(at<0&&/^\\d+$/.test(text)&&Number(text)<names.length)at=Number(text);
    return at;
  };
  const plain=v=>typeof v==="string"||typeof v==="number";
  const title=()=>{
    const label=take("label","title","caption");
    if(plain(label)&&String(label).trim())rest.label=String(label).trim().slice(0,120);
  };`;
