import { chartBound, grain } from './view/codes';

/** Bounds on what is remembered: charts, and all of their parts. */
export const maxTotals = { charts: 16, parts: 1024 };

/**
 * Guest code for a chart whose values add up to a fixed total. The value a
 * person drags is the value they get, and the others make room for it. It
 * works in thousandths, as the values travel, so nothing gets lost.
 */
export const totalRuntime = /* @__PURE__ */ (() => `
 // What the person did to each chart, the latest last: the part they hold, the
 // values before they took it, the parts they set earlier and the result. The
 // host keeps it beside the state. A program can neither read nor change it.
 let totals=given,asked,charts=[],drawing=0;
 const near=(a,b,total)=>a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<=1e-6*total);
 // Its part of the answer and its title tell a chart, not what its labels say.
 const same=a=>b=>a.node===b.node&&a.title===b.title&&a.nth===b.nth;
 // A part was drawn again. Its charts may have come, gone or changed titles.
 const settleTotals=cell=>{
   const old=cell.charts,now=cell.charts=charts;
   if(!totals.length&&!asked)return;
   const twins=(list,title)=>list.filter(c=>c.title===title).length;
   const born=old?now.filter(c=>!twins(old,c.title)):[];
   const follow=memo=>{
     const count=twins(now,memo.title);
     // Of several with one title no one can tell which came or went.
     if(count)return old&&![0,count].includes(twins(old,memo.title))?undefined:memo;
     // One with a new title and the same values. Or it is out of sight.
     const [to,more]=born.filter(c=>near(c.values,memo.last,c.total));
     return to&&!more?{...memo,title:to.title,nth:to.nth}:memo;
   };
   // The person's edit counts once the program shows it in that part. Others
   // may be drawn first.
   const mine=asked&&asked.node===drawing&&asked;
   const memo=mine&&follow(mine);
   const chart=memo&&now.find(same(memo));
   if(chart&&near(chart.values,memo.last,chart.total))totals=totals.filter(m=>!same(mine)(m)).concat(memo);
   let parts=0;
   totals=totals.flatMap(m=>m.node===drawing?follow(m)??[]:m)
     .filter((m,i,all)=>!all.slice(i+1).some(same(m))).reverse()
     .filter((m,i)=>i<${maxTotals.charts}&&(parts+=m.last.length)<=${maxTotals.parts}).reverse();
   if(mine)asked=undefined;
 };
 // Limits within which the others can always make room. No usable total is none.
 s.fitTotal=(rest,values)=>{
   const exact=n=>Math.round(n*${grain})/${grain};
   const total=typeof rest.total==="number"?exact(rest.total):0;
   const others=values.length-1;
   if(!(total>0&&total<=${chartBound})||others<0||!values.every(Number.isFinite)){delete rest.total;return}
   const title=typeof rest.label==="string"?rest.label.trim():"";
   const chart={node:drawing,title,nth:charts.filter(c=>c.title===title).length,values,total};
   charts.push(chart);
   let {min=0,max=total}=rest;
   min=Math.floor(min*${grain}+1e-6)/${grain};
   max=Math.ceil(max*${grain}-1e-6)/${grain};
   if(!(min*(others+1)<=total))min=0;
   if(!(max*(others+1)>=total))max=total;
   // A value past them has its place too, as the page shows it.
   min=Math.min(min,Math.max(0,exact(Math.min(...values))));
   max=Math.max(max,exact(Math.max(...values)));
   rest.total=total;
   rest.min=Math.max(min,exact(total-others*max));
   rest.max=Math.min(max,exact(total-others*min));
   if(rest.step===undefined){
     const rough=total/100,power=10**Math.floor(Math.log10(rough)+1e-9);
     const step=[1,2,5,10].find(n=>n*power>=rough*(1-1e-9))*power;
     rest.step=Math.max(${1 / grain},[total,min,max,...values].every(Number.isInteger)?1:0,step);
   }
   return chart;
 };
 s.share=({node,title,nth,values},at,value,{total,min,max,step})=>{
   const exact=n=>Math.round(n*${grain});
   const known=totals.find(same({node,title,nth}));
   const goesOn=known&&near(values,known.last,total);
   // Another part was taken hold of. The one before is one they set.
   const {base,set}=goesOn&&known.at===at?known:{
     base:values.map(n=>exact(n)/${grain}),
     set:goesOn?known.set.concat(known.at).filter(i=>i!==at):[],
   };
   const low=exact(min),high=exact(max),unit=Math.max(1,exact(step))||1;
   const list=base.map(n=>Math.min(high,Math.max(low,exact(n))));
   list[at]=Math.min(high,Math.max(low,exact(value)));
   // Share an amount in proportion to what each has above its least, none past
   // its most, in whole steps. What rounding cut most gets the rest.
   function spread(pool,sum){
     const goal=new Map(),size=i=>list[i]-low;
     let open=pool,left=sum-low*pool.length;
     while(open.length){
       const weight=open.reduce((n,i)=>n+size(i),0);
       const want=i=>weight>0?left*size(i)/weight:left/open.length;
       const over=open.filter(i=>want(i)>high-low);
       for(const i of over.length?over:open)goal.set(i,Math.min(high-low,want(i)));
       if(!over.length)break;
       left-=(high-low)*over.length;
       open=open.filter(i=>!over.includes(i));
     }
     let spare=sum;
     for(const i of pool){list[i]=low+Math.floor((goal.get(i)+1e-6)/unit)*unit;spare-=list[i]}
     pool=pool.slice().sort((a,b)=>goal.get(b)-list[b]-goal.get(a)+list[a]);
     for(const most of [unit,Infinity])for(const i of pool){
       const more=Math.min(most,most===unit?Math.floor(spare/unit)*unit:spare,high-list[i]);
       list[i]+=more;spare-=more;
     }
   }
   // Parts the person set give way last, and the latest of them last of all.
   const tiers=[list.flatMap((_,i)=>i===at||set.includes(i)?[]:[i]),...set.map(i=>[i])];
   let rest=exact(total)-list[at];
   let later=tiers.flat().reduce((n,i)=>n+list[i],0);
   for(const pool of tiers){
     later-=pool.reduce((n,i)=>n+list[i],0);
     const sum=Math.min(high*pool.length,Math.max(low*pool.length,rest-later));
     spread(pool,sum);
     rest-=sum;
   }
   const last=list.map(n=>n/${grain});
   asked={node,title,nth,at,set,base,last};
   return last.slice();
 };
`)();
