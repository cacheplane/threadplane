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
 * Guest helpers for words that are too many for their place. `cut` ends them
 * in an ellipsis, at the end of a whole character: an emoji, a flag and a
 * letter with its accents stay in one piece. `cuts` does the same for names
 * that have to be told apart. Where two come out alike, they keep their ends
 * and lose their middles, and where only their middles differ, they keep what
 * is different. What a name points at is always found before any of them is
 * cut.
 */
export const guestCut = `
  const wholeAt=(v,n)=>{
    const more=/^(?:[\\p{M}\\u200d]|[\\u{1f3fb}-\\u{1f3ff}\\u{e0020}-\\u{e007f}])/u;
    while(n>0&&n<v.length&&(/[\\udc00-\\udfff]/.test(v[n])||more.test(v.slice(n,n+2))||v[n-1]==="\\u200d"))n--;
    // A flag is two letters. The place after an odd one is inside it.
    const flags=/^\\ud83c[\\udde6-\\uddff]/.test(v.slice(n))?/(?:\\ud83c[\\udde6-\\uddff])*$/.exec(v.slice(0,n))[0].length:0;
    return flags%4?n-2:n;
  };
  const cut=(v,most)=>v.length>most?v.slice(0,wholeAt(v,most-1)).trimEnd()+"\\u2026":v;
  const cuts=(all,most)=>{
    const after=(v,from)=>{while(from<v.length&&wholeAt(v,from)!==from)from++;return v.slice(from)};
    const half=Math.floor(most/2);
    // The names of others that come out as this one does.
    const alike=(short,i)=>all.filter((v,j)=>short[j]===short[i]&&v!==all[i]);
    const once=all.map(v=>cut(v,most));
    const twice=all.map((v,i)=>alike(once,i).length?cut(v,most-half)+after(v,v.length-half):once[i]);
    const rows=new Map();
    return all.map((v,i)=>{
      const others=alike(twice,i);
      if(!others.length)return twice[i];
      // In order, a name stands beside the one that it is like for longest.
      let row=rows.get(twice[i]);
      if(!row)rows.set(twice[i],row=[...new Set([v,...others])].sort());
      const at=row.indexOf(v);
      // The last place up to which it is one of the others, and a little before it.
      const same=Math.max(...[row[at-1],row[at+1]].map(o=>{
        let n=0;
        if(o===undefined)return n;
        while(v.slice(n,n+32)===o.slice(n,n+32))n+=32;
        while(v[n]===o[n])n++;
        return n;
      }));
      return cut(v,most-half)+cut(after(v,same-Math.floor(half/4)),half);
    });
  };`;

/**
 * Guest helpers. `take` reads a prop under its name or a habit and removes
 * them all, so only the fields of the item stay. A record's fields carry a
 * dollar sign, as the compiler writes them. `placeOf` finds what a position,
 * a name or a position written as text points at, and -1 for nothing. The
 * names are those the answer wrote, whole, and not what is drawn of them.
 * `plain` is true of a text or a number, which is all that words may be.
 * `finder` is `placeOf` for records with an id: an end may be the id too.
 * Numbers are ids only where every number among the ends is one, since a list
 * that begins at 0 has places in it.
 */
export const guestHabits = /* @__PURE__ */ (() => `${guestCut}
  const take=(...keys)=>{let found;for(const key of keys){const v=rest[key];if(found==null&&v!==undefined)found=v;delete rest[key]}return found};
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const field=(from,...keys)=>{for(const key of keys)if(Object.prototype.hasOwnProperty.call(from,"$"+key))return from["$"+key]};
  // The case and the breaks between words are no part of a name. All ends of
  // all lines ask for the same names, which may grow by one that is new.
  const folded=v=>v.replace(/\\s+/g," ").trim().toLowerCase();
  const folds=new Map();
  const nameAt=(names,text)=>{
    const at=names.indexOf(text);
    if(at>=0)return at;
    let known=folds.get(names);
    if(known?.length!==names.length)folds.set(names,known=names.map(folded));
    return known.indexOf(folded(text));
  };
  const placeOf=(names,v,named)=>{
    if(typeof v==="number"&&!named){v=Math.round(v);return v>=0&&v<names.length?v:-1}
    if(typeof v!=="string"&&typeof v!=="number")return -1;
    const text=String(read(v)).trim();
    let at=nameAt(names,text);
    if(at<0&&/^\\d+$/.test(text)&&Number(text)<names.length)at=Number(text);
    return at;
  };
  const plain=v=>typeof v==="string"||typeof v==="number";
  const finder=(ids,names,ends,named)=>{
    const own=names.map((_,i)=>plain(ids[i])?String(ids[i]).trim():"");
    const byId=v=>{const text=plain(v)?String(read(v)).trim():"";return text?nameAt(own,text):-1};
    const counted=ends.every(v=>typeof v!=="number"||byId(v)>=0);
    return v=>{
      if(typeof v==="number"&&!counted)return placeOf(names,v,named);
      const at=byId(v);
      // A name as it was written comes before an id in another case.
      return at<0||own[at]!==String(v).trim()&&names.includes(String(v).trim())?placeOf(names,v,named):at;
    };
  };
  const title=()=>{
    const label=take("label","title","caption");
    if(plain(label)&&String(label).trim())rest.label=cut(String(label).trim(),120);
  };`)();
