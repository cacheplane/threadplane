// QuickJS counts branches and calls. One operator or native call over a long
// list or text counts as one or none, however long it takes, and nothing can
// interrupt it. This runs in every new guest before anything else. It makes
// such work take steps in proportion to its size.
export const guestWork = `(()=>{
  "use strict";
  // One is about the time to compare one entry of a list. An eighth of a
  // loop turn takes as long, so this spends n/4 steps.
  const spend=n=>{for(let i=n/8;i>0;i--);};
  // Every text a guest makes passes here, so adding cannot double one forever.
  const short=v=>{
    if(typeof v==="string"&&v.length>16384)throw Error("Text too long: one text holds at most 16,384 characters");
    return v;
  };
  function count(proto,names,cost){
    for(const name of names){
      const native=proto[name];
      proto[name]=function(...args){
        args.forEach(read);
        spend(cost(this,args[0]));
        const result=native.apply(this,args);
        spend(result.length);
        return short(result);
      };
    }
  }
  const list=Array.prototype;
  const text=String.prototype;
  count(list,["concat","reverse","slice"],()=>0);
  // Entries nearly always differ at once, even from a long text.
  count(list,["includes","indexOf","lastIndexOf"],(from,x)=>from.length*(1+(typeof x==="string"?x.length:0)/64));
  // Writing out a number takes longer than copying it.
  count(list,["join"],from=>from.length*32);
  count(text,["concat","padEnd","padStart","repeat","slice","substring","toLowerCase","toUpperCase","trim","trimEnd","trimStart"],()=>0);
  // A text may match nearly all of the other one at every place.
  count(text,["includes","indexOf","lastIndexOf","split"],(from,x)=>from.length*(1+String(x).length/4));
  count(String,["fromCharCode"],()=>0);
  // A place or a count of digits may be a long text too, which is read to make
  // a number of it.
  for(const [proto,names] of [
    [list,["at"]],
    [text,["at","charAt","charCodeAt","codePointAt","endsWith","startsWith"]],
    [Number.prototype,["toFixed","toPrecision","toString"]],
  ])for(const name of names){
    const native=proto[name];
    proto[name]=function(...args){
      args.forEach(read);
      return native.apply(this,args);
    };
  }
  // The usual order, compared by a function so that each comparison counts.
  const sort=list.sort;
  list.sort=function(by=(a,b)=>{
    a=read(String(a));b=String(b);
    return a<b?-1:a>b?1:0;
  }){
    spend(this.length);
    return sort.call(this,by);
  };
  list.flat=function(depth=1){
    depth=Number(read(depth));
    const flat=[];
    const walk=(from,depth)=>{
      for(let i=0;i<from.length;i++){
        if(Array.isArray(from[i])&&depth>=1)walk(from[i],depth-1);
        else flat.push(from[i]);
      }
    };
    walk(this,depth);
    return flat;
  };
  list.flatMap=function(fn){return this.map(fn).flat()};
  // For the operators, which the compiler routes here. The first two pay for
  // reading a text to compare it or to make a number of it.
  const read=globalThis.read=v=>{
    if(typeof v==="string"&&v.length>64)spend(v.length);
    return v;
  };
  globalThis.spread=from=>{spend(from.length);return from};
  globalThis.add=(a,b)=>{
    const sum=a+b;
    return typeof sum==="string"?short(sum):sum;
  };
  // How many a formula needs. 2.4*1.8/(0.3*0.6) comes to a hair over 24, and a
  // person would buy a box too many. Past a millionth it is a part of the
  // number, however large that is. Next to nothing still needs one: a clock
  // that counts down gets there, and none would be a place outside its list.
  // Rounding down has no such rule, since one more would be past the end.
  globalThis.ceil=n=>{
    n=+n;
    const whole=Math.round(n);
    return whole>0&&n-whole<=Math.min(1e-6,1e-12*n)?whole:Math.ceil(n);
  };
})()`;
