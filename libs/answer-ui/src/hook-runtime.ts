import { jsLiteral } from './js-literal';
import { notState, stateRule } from './state-rule';

// Inserted only into the fixed selective bootstrap of hook answers. The
// sandbox owns callbacks. Only bounded clock ids and periods cross the wire.
export const hookRuntime = /* @__PURE__ */ (() => `
  const hooks = [], clocks = new Map(), exports = new Map(), seeds = [];
  let cursor, count, phase, renderHooks, pending, owner, serial=0, changed=false;

  function hook(kind) {
    if(phase!=="render" || cursor>=20) throw Error("Invalid hook call");
    const cell=hooks[cursor++] ??= {kind};
    if(cell.kind!==kind) throw Error("Changed hook order");
    return cell;
  }
  function useState(seed,name="A state") {
    const cell=hook("state");
    if(!cell.set) {
      const index=slot++;
      if(index>=16)throw Error("Too many state slots");
      if(index>=state.length)state.push(seed);
      seeds[index]=seed;
      cell.index=index;
      cell.set=value=>{
        if(phase!=="event")throw Error("Expected event");
        const prior=state[index];
        const next=typeof value==="function"?value(prior):value;
        validate(next,name);
        if(!Object.is(prior,next)){state[index]=next;changed=true}
      };
    }
    validate(state[cell.index],name);
    return [state[cell.index],cell.set];
  }
  function validate(value,name){
    const scalar=v=>v===null||Number.isFinite(v)||typeof v==="boolean"||typeof v==="string"&&v.length<=1024;
    const list=Array.isArray(value);
    if(scalar(value)||list&&value.length<=256&&value.every(scalar))return;
    const object=v=>typeof v==="object"&&v!==null;
    // Never a text itself, which a person may have typed.
    const kind=v=>typeof v==="string"?"a text that is too long":typeof v==="function"?"a function":String(v);
    throw Error(name+" "+(
      list&&value.some(object)?${jsLiteral(notState.nested)}:
      object(value)&&!list?${jsLiteral(notState.object)}:
      "holds "+(!list?kind(value):value.length>256?"a list that is too long":"a list with "+kind(value.find(v=>!scalar(v)))+" in it")+${jsLiteral(': ' + stateRule)}
    ));
  }
  // Whether anything is no longer where the answer began, as after a reader's move. It goes by the state alone,
  // so a guest that is built again finds the same.
  const begun=()=>state.some((v,i)=>!Object.is(v,seeds[i]));
  function useEffect(fn,deps){
    const cell=hook("effect");
    if(!cell.deps||cell.deps.length!==deps.length||deps.some((v,i)=>!Object.is(v,cell.deps[i]))){
      cell.deps=deps;
      pending.push({cell,fn});
    }
  }
  const clock={every(ms,fn){
    if(phase!=="effect"||clocks.size>=4||ms<50||ms>60000||!Number.isInteger(ms))throw Error("Invalid clock");
    const id=++serial;
    // The same after a rebuild, whatever order the clocks started in.
    const place=hooks.findIndex(cell=>cell.ids===owner)+"."+owner.size;
    owner.add(id);
    clocks.set(id,{id,ms,fn,place});
    return ()=>{clocks.delete(id)};
  }};
  function cleanup(cell){
    if(cell.off){cell.off();cell.off=undefined}
    // Effects own all of their clocks, including any omitted from a cleanup.
    if(cell.ids)for(const id of cell.ids)clocks.delete(id);
  }
  function render(){
    cursor=0;pending=[];phase="render";
    const fields=renderHooks(useState,useEffect,clock);
    if(count!==undefined&&cursor!==count)throw Error("Changed hook count");
    count=cursor;
    if(slot!==state.length)throw Error("Incompatible hook state");
    for(const [name,value] of Object.entries(fields)){
      let cell=exports.get(name);
      if(!cell){cell={value};exports.set(name,cell);bind(name,cell)}
      else if(!Object.is(value,cell.value)){cell.value=value;cell.changed=epoch}
    }
    phase="cleanup";
    for(const {cell} of pending)cleanup(cell);
    for(const {cell,fn} of pending){
      phase="effect";
      owner=cell.ids=new Set();
      cell.off=fn();
      owner=undefined;
      if(cell.off!==undefined&&typeof cell.off!=="function")throw Error("Invalid cleanup");
    }
    phase=undefined;
  }
  s.hooks=fn=>{renderHooks=fn;render()};
  function event(index,value,deferRender=false){
    phase="event";changed=false;
    if(index===-4)clocks.get(value)?.fn();
    else {
      const node=components[index].value;
      if(node.type==="button")node.onPress();
      else if(node.type==="view")node.activate(value);
      else node.onChange(value);
    }
    phase=undefined;
    if(changed&&!deferRender)render();
  }
  function disposeHooks(){
    phase="cleanup";
    for(const cell of hooks)cleanup(cell);
    clocks.clear();
  }
`)();
