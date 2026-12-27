import * as z from 'zod';
import type { GraphItem } from '../view/graph.js';
import { jsLiteral } from '../js-literal.js';
import { guestHabits, paint } from './habits.js';

// <graph label nodes edges layout directed mark onPress />
// Things and the lines between them: a tree, a state machine, a linked list,
// a call stack, what depends on what.

/** What a model may write on a graph, with the names it reaches for. */
export const graphAttributes: readonly string[] = [
  'label',
  'title',
  'caption',
  'nodes',
  'vertices',
  'edges',
  'links',
  'layout',
  'kind',
  'type',
  'direction',
  'directed',
  'undirected',
  'mark',
  'marks',
  'marked',
  'highlight',
  'path',
  'onPress',
];

const at = z.number().int().min(0).max(39);
/** The fields a graph adds to an item. Its `label` and `press` are the ones every item has. */
export const graphFields = {
  nodes: z
    .array(z.tuple([z.string().max(120), z.union([z.literal(''), paint])]))
    .min(1)
    .max(40)
    .optional(),
  edges: z
    .array(z.tuple([at, at, z.string().max(60)]))
    .max(80)
    .optional(),
  layout: z.enum(['tree', 'flow', 'ring', 'line', 'stack']).optional(),
  directed: z.literal(false).optional(),
  marked: z.array(at).min(1).max(80).optional(),
};

/** What is wrong with a graph that has the right fields, in words for the model. */
export function checkGraph(p: Partial<GraphItem>): string | undefined {
  const { nodes, edges, layout, marked } = p;
  if (!nodes?.length) return 'graph nodes: expected 1 to 40 nodes';
  if (!edges) return 'graph edges: expected a list';
  if (!layout) return 'graph layout: expected tree, flow, ring, line or stack';
  const missing = edges.findIndex(
    ([from, to]) => from >= nodes.length || to >= nodes.length
  );
  if (missing >= 0)
    return `graph edges[${missing}]: there are ${nodes.length} nodes, so the last position is ${nodes.length - 1}`;
  if (marked?.some((node) => node >= nodes.length))
    return `graph mark: there are ${nodes.length} nodes, so the last position is ${nodes.length - 1}`;
  return undefined;
}

// Layouts by the words people use for them. Anything else is a flow.
const layouts = {
  tree: 'tree hierarchy topdown td tb binarytree bst heap org',
  ring: 'ring circle circular cycle radial statemachine states',
  line: 'line list row chain linkedlist linear pipeline horizontal array queue',
  stack: 'stack column vertical layers callstack',
};
// Colors by the words people use for them.
const paints = {
  green: 'good',
  success: 'good',
  ok: 'good',
  yellow: 'warn',
  orange: 'warn',
  amber: 'warn',
  warning: 'warn',
  red: 'bad',
  danger: 'bad',
  error: 'bad',
  blue: 'info',
  gray: 'muted',
  grey: 'muted',
  accent: 'signal',
  primary: 'signal',
};

/**
 * Turns the props of a graph into the item. An edge names its ends by
 * position or by the text of the node. Where every node is a number and every
 * number an edge writes is one of them, as in a search tree, the numbers are
 * names. A line to a node that is not there is refused, and names the edge.
 */
export const graphGuest = /* @__PURE__ */ (() => `(rest,children,handlers)=>{${guestHabits}
  title();
  const raw=take("nodes","vertices");
  if(Array.isArray(raw)&&!raw.length)return null;
  if(!Array.isArray(raw))throw Error('graph nodes: expected a list of 1 to 40 texts, like nodes={["A","B"]}');
  if(raw.length>40)throw Error("graph nodes: "+raw.length+" nodes are too many to read. Draw 40 or fewer");
  const known=${jsLiteral(paints)};
  const ids=[];
  rest.nodes=raw.map((node,i)=>{
    let text=node,tone;
    if(Array.isArray(node))[text,tone]=node;
    else if(record(node)){
      ids[i]=field(node,"id");
      text=field(node,"label","text","name","value","id");
      tone=field(node,"paint","fill","color","tone");
    }
    if(text!=null&&!plain(text))throw Error("graph nodes["+i+"]: expected a text, or [text, paint]");
    text=text==null?"":String(text).trim();
    tone=typeof tone==="string"?color(read(tone).trim().toLowerCase()):"";
    tone=known[tone]??tone;
    return [text,/^(ink|muted|signal|tint|paper|good|warn|bad|info|#[0-9a-f]{6})$/.test(tone)?tone:""];
  });
  // An edge finds its nodes by their whole texts. Only what is drawn is cut.
  const names=rest.nodes.map(node=>node[0]);
  cuts(names,120).forEach((text,i)=>{rest.nodes[i][0]=text});
  const count=names.length;
  let way=take("layout","kind","type");
  way=typeof way==="string"?read(way).toLowerCase().replace(/[^a-z]/g,""):"";
  take("direction");
  rest.layout="flow";
  const layouts=${jsLiteral(layouts)};
  for(const name in layouts)if(way&&layouts[name].split(" ").includes(way))rest.layout=name;
  let lines=take("edges","links");
  // A list is a chain as it stands.
  if(lines==null)lines=rest.layout==="line"?names.slice(1).map((_,i)=>[i,i+1]):[];
  if(lines===false||lines===0)lines=[];
  // {closed && [2, 0]} is no line where it is not closed.
  if(Array.isArray(lines))lines=lines.filter(line=>line!==null&&line!==false);
  if(!Array.isArray(lines))throw Error('graph edges: expected a list of [from, to] or [from, to, text], like edges={[[0,1],[1,2,"next"]]}');
  if(lines.length>80)throw Error("graph edges: "+lines.length+" edges are too many to read. Draw 80 or fewer");
  const ends=lines.map(line=>{
    if(typeof line==="string"){
      const [from,to,...more]=read(line).split(/\\s*(?:-+>|→|—|--)\\s*/);
      return more.length?[]:[from,to];
    }
    if(record(line))return [field(line,"from","source"),field(line,"to","target"),field(line,"text","label")];
    return Array.isArray(line)?line:[];
  });
  const marks=take("mark","marks","marked","highlight","path");
  // In a tree of numbers, 50 is the node that says 50 and not the 51st. A
  // mark does not change what the edges say.
  const finding=all=>finder(ids,names,all,names.every(name=>/^-?\\d+(\\.\\d+)?$/.test(name))&&all.every(v=>typeof v!=="number"||names.includes(String(v))));
  const tips=ends.flatMap(end=>end.slice(0,2));
  const find=finding(tips);
  rest.edges=ends.map((end,i)=>{
    const from=find(end[0]),to=find(end[1]);
    // A control can take away the node at its end, and it goes with that.
    if((from<0||to<0)&&handlers&&handlers.begun)return;
    for(const [at,v] of [[from,end[0]],[to,end[1]]])
      if(at<0)throw Error("graph edges["+i+"]: "+(v==null||record(v)||Array.isArray(v)?"an end":JSON.stringify(v))+" is not a node. Write [from, to] and name a node by its position, 0 to "+(count-1)+", or by its exact text");
    // Words on a line are an extra. What is not text is left off.
    return [from,to,plain(end[2])?cut(String(end[2]).trim(),60):""];
  }).filter(Boolean);
  const press=handlers&&handlers.onPress;
  const listed=marks==null?[]:Array.isArray(marks)?marks:[marks];
  // One number beside onPress is the place that was pressed. Any other is what
  // the numbers of the edges are, or else what it can be by itself.
  const readings=[...(press!==undefined&&typeof marks==="number"?[v=>placeOf(names,v)]:[]),finding([...tips,...listed]),finding(listed)];
  const marked=listed.map(v=>readings.map(of=>of(v)).find(at=>at>=0)??-1).filter(at=>at>=0).slice(0,80);
  if(marked.length)rest.marked=marked;
  const directed=take("directed"),loose=take("undirected");
  if(directed===false||directed==="false"||loose===true||loose==="true")rest.directed=false;
  if(press===undefined)return;
  if(typeof press!=="function")throw Error("graph onPress: expected a function, like onPress={(i)=>setPicked(i)}");
  rest.press=true;
  // The handler gets the position of the node.
  return node=>press(node);
}`)();
