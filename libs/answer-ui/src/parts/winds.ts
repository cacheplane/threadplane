/**
 * Guest helpers. `windIn` reads a wind in any form that people write: a text
 * such as `24018G25KT`, `30008MPS`, `VRB03KT`, `24015KT 210V270`, `240 at 18
 * mph`, `from the northwest at 10 kt` or `calm`, also inside a whole weather
 * report, a list such as `[240, 18, 25]` or `[240, "8 m/s"]`, or a record.
 * It gives back `from`, which can be the word `VRB`, `speed` and `gust`,
 * `per`, the unit they are in, or `other` for a unit that is not known,
 * `low` and `high`, the bearings the wind varies between, `light` and `calm`,
 * and `label`, the first other text.
 *
 * `paceOf` gives a unit of speed its one name, or nothing for another word,
 * and `knots` holds how many knots each of them is. `pointed` gives the
 * bearing of a point of the compass. They use `read`, and from the part they
 * are in `numeric`, `record` and `field`.
 */
export const guestWinds = /* @__PURE__ */ (() => `
  const knots={kt:1,"m/s":3600/1852,"km/h":1/1.852,mph:1.609344/1.852};
  const paces=/(kts?|knots?|mps|m\\/s|kmh|km\\/h|kph|mph)(?![a-z])/gi;
  const paceOf=v=>{
    const unit=typeof v==="string"?read(v).trim().toLowerCase():"";
    return /^(kts?|knots?)$/.test(unit)?"kt":/^(mps|m\\/s)$/.test(unit)?"m/s":/^(kmh|km\\/h|kph)$/.test(unit)?"km/h":unit==="mph"?unit:undefined;
  };
  const points=new Map(["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"].map((name,i)=>[name,i*22.5]));
  ["NORTH","NORTHEAST","EAST","SOUTHEAST","SOUTH","SOUTHWEST","WEST","NORTHWEST"].forEach((name,i)=>points.set(name,i*45));
  const pointed=v=>typeof v==="string"?points.get(read(v).trim().toUpperCase().replace(/^(NORTH|SOUTH)[ -](EAST|WEST)$/,"$1$2")):undefined;
  const variable=v=>typeof v==="string"&&/^\\s*(?:light (?:and|&) )?(?:vrb|variable)\\s*$/i.test(read(v));
  // A speed, alone or with its gust: "18 kt", "15G25MPS", "15 kt, gusts to 25 kt". Of two gusts it is the stronger.
  const strength=v=>{
    if(typeof v!=="string")return;
    let per;
    const bare=read(v).slice(0,200).replace(paces,unit=>{per=per??paceOf(unit);return " "}).replace(/\\s+/g," ");
    const m=/^\\s*(\\d{1,3}(?:\\.\\d+)?)\\s*(?:[,(]?\\s*(?:g[a-z :]*(\\d{1,3}(?:\\.\\d+)?)(?:\\s*(?:-|\\u2013|to)\\s*(\\d{1,3}(?:\\.\\d+)?))?(?!\\d).*|(\\d{1,3}(?:\\.\\d+)?)\\s*gusts?\\s*\\)?))?\\s*$/i.exec(bare);
    return m?{speed:Number(m[1]),gust:m[2]||m[4]?Math.max(Number(m[2]??m[4]),Number(m[3]??0)):undefined,per}:undefined;
  };
  const ranged=/[\\s,(]*(?:(\\d{3})V(\\d{3})|(?:variable|varying|varies|variable wind) (?:between |from )?(\\d{3})\\u00b0? ?(?:to|and|-|\\u2013|V) ?(\\d{3})\\u00b0?)\\)?$/i;
  const windOf=v=>{
    if(typeof v!=="string")return;
    let t=read(v).slice(0,600).replace(/\\s+/g," ").trim();
    // A whole report has its time in it, or what one can see after the wind.
    const group=/(?:^| )((?:\\d{3}|VRB)\\d{2,3}(?:G\\d{2,3})?(?:KT|MPS|KMH))((?: \\d{3}V\\d{3})?)(?= |$)(.*)/i.exec(t);
    if(group&&(/ \\d{6}Z /i.test(t)||/^ (?:[MP]?\\d[\\d\\/ ]*SM|\\d{4}|CAVOK)\\b/i.test(group[3])))t=group[1]+group[2];
    let low,high;
    t=t.replace(ranged,(_,a,b,c,d)=>{low=Number(a??c);high=Number(b??d);return ""})
      .replace(/^(?:surface )?winds?:? (?:is |are )?/i,"").replace(/^(?:from|out of) (?:the )?/i,"")
      .replace(/^(\\d.*) (?:from|out of) (?:the )?(.+)$/i,"$2 $1")
      .replace(/^(north|south)[ -](east|west)/i,"$1$2");
    if(/^(?:calm|0{5} ?(?:kts?|mps|kmh)?)$/i.test(t))return {from:0,speed:0,calm:true};
    const light=/^light (?:and|&) (?=vrb|variable)/i;
    const m=/^(\\d{1,3}(?:\\.\\d+)?|[a-z]+)((?:[\\s\\u00b0\\/@,-]|at|deg(?:rees?)?|true|magnetic)*)(.*)$/i.exec(t.replace(light,""));
    if(!m||!/^\\d/.test(m[1])&&!variable(m[1])&&pointed(m[1])===undefined)return;
    const out={from:variable(m[1])?"VRB":m[1],low,high,light:light.test(t)||undefined};
    if(!m[3])return out;
    // With nothing between them the bearing has three numbers, and the speed two or more.
    if(!m[2]&&/^\\d/.test(m[1])&&!(/^\\d{3}$/.test(m[1])&&/^\\d{2,3}(?!\\d)/.test(m[3])))return;
    // A unit that is not known is still the one that is meant.
    const rare=/^(\\d{1,3}(?:\\.\\d+)?) ?((?!gust)[a-z][a-z\\/]*)$/i.exec(m[3]);
    const strong=strength(m[3])??(rare&&{speed:Number(rare[1]),other:rare[2]});
    return strong?Object.assign(out,strong):undefined;
  };
  // Five numbers in a text are a bearing and a speed, and not a bearing.
  const directed=v=>(numeric(v)||pointed(v)!==undefined||variable(v))&&!(typeof v==="string"&&/^\\s*\\d{5,}\\s*$/.test(read(v)));
  // One that has no bearing yet, as in [from, 18], takes no other number for it.
  const windIn=v=>{
    const out={};
    let more=[];
    if(record(v)){
      out.from=field(v,"from","bearing","direction","dir","at");
      out.speed=field(v,"speed","knots","kt","velocity");
      out.gust=field(v,"gust","gusts","gusting","gustSpeed");
      out.label=field(v,"label","name","text");
      const unit=field(v,"unit","units");
      out.per=paceOf(unit);
      if(!out.per&&typeof unit==="string"&&read(unit).trim())out.other=read(unit).trim();
      if(typeof out.from==="string"&&!directed(out.from)){
        const told=windOf(out.from);
        if(told)for(const key in told)out[key]=key==="from"?told.from:out[key]??told[key];
      }
    }else{
      const all=Array.isArray(v)?v:[v],at=all[0]==null?-1:all.findIndex(directed);
      if(at<0){
        const i=all.findIndex(windOf);
        if(i<0)return out;
        Object.assign(out,windOf(all[i]));
        more=all.filter((_,k)=>k!==i);
      }else{out.from=all[at];more=all.slice(at+1)}
      const numbers=out.speed===undefined?more.filter(numeric):[];
      if(numbers.length)out.speed=numbers[0];
      // The second number is the gust. More of them are something else.
      if(numbers.length===2)out.gust=numbers[1];
      for(const word of more){
        if(typeof word!=="string"||numeric(word))continue;
        const range=/^\\s*(\\d{3})V(\\d{3})\\s*$/i.exec(read(word));
        if(range){out.low=Number(range[1]);out.high=Number(range[2])}
        else if(paceOf(word))out.per=out.per??paceOf(word);
        else if(out.speed===undefined&&strength(word))out.speed=word;
        else out.label=out.label??word;
      }
    }
    if(variable(out.from))out.light=out.light??(/light/i.test(read(out.from))||undefined);
    const strong=strength(out.speed);
    if(strong&&!numeric(out.speed)){out.speed=strong.speed;out.gust=out.gust??strong.gust;out.per=out.per??strong.per}
    return out;
  };`)();
