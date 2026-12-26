/**
 * Guest helpers for days of the calendar. The guest has no clock and no zones:
 * a date is the day it names, wherever it is read. `days` counts from
 * 1970-01-01 to a day, and `civil` goes back. `calendar` reads a date as people
 * write one, as days with the time as a part of one, or gives nothing.
 * `dated` writes one, which also compares in order as text.
 */
export const guestDates = `
  const days=(y,m,d)=>{
    if(m<3)y-=1;
    const era=Math.floor(y/400),yoe=y-era*400,doy=Math.floor((153*(m>2?m-3:m+9)+2)/5)+d-1;
    return era*146097+yoe*365+Math.floor(yoe/4)-Math.floor(yoe/100)+doy-719468;
  };
  const civil=n=>{
    n+=719468;
    const era=Math.floor(n/146097),doe=n-era*146097,yoe=Math.floor((doe-Math.floor(doe/1460)+Math.floor(doe/36524)-Math.floor(doe/146096))/365);
    const doy=doe-(365*yoe+Math.floor(yoe/4)-Math.floor(yoe/100)),mp=Math.floor((5*doy+2)/153),m=mp<10?mp+3:mp-9;
    return [yoe+era*400+(m<3?1:0),m,doy-Math.floor((153*mp+2)/5)+1];
  };
  const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
  // 2022-09-17, with a time after it, a month as 2022-09, or the month by its
  // name. A day past the end of its month is the last of it.
  const calendar=v=>{
    if(typeof v!=="string")return;
    const text=read(v).trim();
    let y,m,d=1,minutes=0;
    const iso=/^(\\d{4})[-\\/](\\d{1,2})(?:[-\\/](\\d{1,2}))?(?:[T ]\\s*(\\d{1,2}):([0-5]\\d)(?::[0-5]\\d(?:\\.\\d+)?)?)?\\s*(?:Z|[+-]\\d\\d:?\\d\\d)?$/i.exec(text);
    const named=iso?null:/^(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?([a-z]{3,9})\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?)?,?\\s+(\\d{4})$/i.exec(text);
    if(iso){
      [y,m]=[Number(iso[1]),Number(iso[2])];
      if(iso[3]!==undefined)d=Number(iso[3]);
      if(iso[4]!==undefined)minutes=Number(iso[4])*60+Number(iso[5]);
    }else if(named&&!(named[1]&&named[3])){
      m=months.findIndex(name=>name.startsWith(named[2].toLowerCase()))+1;
      y=Number(named[4]);
      d=Number(named[1]??named[3]??1);
    }else return;
    if(!(y>=1&&m>=1&&m<=12&&d>=1&&d<=31&&minutes<1440))return;
    const first=days(y,m,1);
    return Math.min(first+d-1,days(m<12?y:y+1,m<12?m+1:1,1)-1)+minutes/1440;
  };
  const two=n=>String(n).padStart(2,"0");
  const dated=(v,timed)=>{
    const all=Math.round(v*1440),day=Math.floor(all/1440),time=all-day*1440,[y,m,d]=civil(day);
    return String(y).padStart(4,"0")+"-"+two(m)+"-"+two(d)+(timed?"T"+two(Math.floor(time/60))+":"+two(time%60):"");
  };`;

/** `addDays` and `daysBetween` of the language, on the `s` of the JSX runtime. */
export const dateRuntime = /* @__PURE__ */ (() => `{${guestDates}
  // What came in place of a date or a count, short.
  const got=v=>typeof v==="string"?JSON.stringify(v.slice(0,40)):v!==null&&["object","function"].includes(typeof v)?"a "+(Array.isArray(v)?"list":typeof v==="object"?"record":"function"):String(v);
  const day=(name,v)=>{
    const at=calendar(v);
    if(at===undefined)throw Error(name+" needs a date such as \\"2026-08-23\\" or \\"2026-08-23T09:30\\", and got "+got(v));
    return at;
  };
  // A date with a time keeps one. Without, a part of a day changes nothing
  // until it reaches midnight.
  s.addDays=(date,count)=>{
    const from=day("addDays",date);
    const by=typeof count==="string"&&read(count).trim()?Number(count):count;
    if(typeof by!=="number"||!Number.isFinite(by))throw Error("addDays needs a number of days, and got "+got(count));
    // To the minute first, or the last of a day could round to the year 10000.
    const to=Math.round((from+by)*1440)/1440;
    if(!(to>=days(1,1,1)&&to<days(10000,1,1)))throw Error("addDays goes past the years 1 to 9999");
    return dated(to,date.includes(":"));
  };
  s.daysBetween=(from,to)=>Math.round((day("daysBetween",to)-day("daysBetween",from))*1440)/1440;
 }`)();
