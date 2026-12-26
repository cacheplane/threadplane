/**
 * Guest helpers. A wind as a report or a person writes it: `24018G25KT`,
 * `30008MPS`, `VRB03KT`, `24015KT 210V270`, `240 at 18 mph` or `calm`.
 * `paceOf` gives a unit of speed its one name, or nothing for another word,
 * and `knots` holds how many knots each of them is. `reported` gives the text
 * back with that unit written as `kt`, and beside it the unit, the two
 * bearings the wind varies between, and whether it is calm. `variable` is
 * true of a word that says the wind has no direction. They use `read`.
 */
export const guestWinds = /* @__PURE__ */ (() => `
  const knots={kt:1,"m/s":3600/1852,"km/h":1/1.852,mph:1.609344/1.852};
  const paceOf=v=>{
    const unit=typeof v==="string"?read(v).trim().toLowerCase():"";
    return /^(kts?|knots?)$/.test(unit)?"kt":/^(mps|m\\/s)$/.test(unit)?"m/s":/^(kmh|km\\/h|kph)$/.test(unit)?"km/h":unit==="mph"?unit:undefined;
  };
  const variable=v=>typeof v==="string"&&/^\\s*(vrb|variable)\\s*$/i.test(read(v));
  const reported=v=>{
    let low,high,per;
    const said=read(v).trim()
      .replace(/[\\s,]+(\\d{3})V(\\d{3})$/i,(_,from,to)=>{low=Number(from);high=Number(to);return ""})
      .replace(/(kts?|knots?|mps|m\\/s|kmh|km\\/h|kph|mph)(?![a-z])/gi,unit=>{per=per??paceOf(unit);return "kt"});
    return {said,per,low,high,calm:/^(calm|0{5}(kt)?)$/i.test(said)};
  };`)();
