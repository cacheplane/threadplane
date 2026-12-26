// Type notation is for the model to read. The generated file remains plain JSX.
export const typedProps = `Props (types for reference only):
type Paint = "ink" | "signal" | "muted" | "tint" | "paper" (background) | Tone | "#rrggbb"
type Tone = "good" | "warn" | "bad" | "info"
type N = number
type Point = [N, N]
type Drag = { label: string, onDrag: (x:N, y:N) => void, dragX?: [min:N, max:N], dragY?: [min:N, max:N], display?: string }
type Press = { label: string, onPress: () => void }
type Look = { dash?:boolean|N, opacity?:N }
type Fill = Look & { fill:Paint, stroke?:Paint, strokeWidth?:N }
type Stroke = Look & { stroke:Paint, strokeWidth?:N, arrow?:boolean|"start"|"both", cap?:"round" }
type Elements = {
  row: {}, stack: {}, grid: {columns:N},
  box: {fill?:Paint, label?:string, pressed?:boolean, disabled?:boolean, onPress?:()=>void},
  details: {label:string, open?:boolean},
  input: {label:string, disabled?:boolean} & (
    {type:"range", min:N, max:N, step?:N, value:N, display?:string, onChange:(n:N)=>void} |
    {type:"number", min?:N, max?:N, step?:N, value:N, onChange:(n:N)=>void} |
    {type:"time", value:N, min?:N, max?:N, step?:N, onChange:(minutes:N)=>void} |
    {type:"text", value:string, onChange:(s:string)=>void, onEnter?:()=>void} |
    {type:"checkbox", checked:boolean, onChange:(v)=>void}),
  select: {label:string, options:string[], value:string, disabled?:boolean, onChange:(v)=>void},
  choice: {label:string, options:string[], value:string, disabled?:boolean, onChange:(v)=>void},
  metric: {label:string, value:string|N, tone?:Tone, detail?:string},
  note: {tone?:Tone, label?:string},
  badge: {tone?:Tone},
  facts: {label?:string, rows:[name:string, value:string|N][]},
  table: {label?:string, columns:string[], rows:(string|N|[string|N, Tone])[][], mark?:N|N[], onMark?:(row:N)=>void},
  chart: {kind:"line"|"bar", label:string, unit?:string, labels:string[], mark?:N, onMark?:(i:N)=>void, onChange?:(i:N, value:N, all:N[])=>void, total?:N, min?:N, max?:N, step?:N} & ({values:N[]} | {series:[name:string, values:N[]][]}),
  button: {onPress:()=>void, label?:string, pressed?:boolean, disabled?:boolean},
  text: {size?:"large"|"small", tone?:"muted", x?:N, y?:N, anchor?:"start"|"end", rotate?:N, weight?:"bold"},
  svg: {width:N, height:N, label:string},
  g: {x?:N, y?:N, rotate?:N, scale?:N, opacity?:N},
  rect: Fill & {x:N,y:N,width:N,height:N,rx?:N} & ({} | Drag | Press),
  circle: Fill & {cx:N,cy:N,r:N} & ({} | Drag | Press),
  ellipse: Fill & {cx:N,cy:N,rx:N,ry:N},
  sector: Fill & {cx:N,cy:N,r:N,inner?:N,from:N,to:N} & ({} | Press),
  polygon: Fill & {points:Point[]},
  line: Stroke & {x1:N,y1:N,x2:N,y2:N},
  polyline: Stroke & {points:Point[]},
  arc: Stroke & {cx:N,cy:N,r:N,from:N,to:N},
  path: Stroke & {d:string, fill?:Paint},
  meter: {label:string, unit?:string, max:N} & ({value:N, min?:N, display?:string, kind?:"bar"|"dial", zones?:[upTo:N, paint:Paint][], marks?:[at:N, name:string, paint?:Paint][]} | {parts:[name:string, amount:N, paint?:Paint][]}),
  plot: {label:string, x:string, y:string, lines?:[name:string, points:Point[], paint?:Paint][], areas?:[name:string, corners:Point[], paint?:Paint][], dots?:[name:string, x:N, y:N, paint?:Paint][], rules?:[name:string, axis:"x"|"y", value:N, paint?:Paint][], xMin?:N, xMax?:N, yMin?:N, yMax?:N, logX?:boolean, logY?:boolean} & ({} | {mark:N, step:N, onMark:(x:N)=>void} | {handle:Point, stepX:N, stepY:N, onDrag:(x:N, y:N)=>void}),
  timeline: {label:string, spans:[name:string, from:N|string, to?:N|string, paint?:Paint, detail?:string][], unit?:string, format?:"clock"|"duration", ticks?:[at:N|string, name?:string][], mark?:N|string, step?:N, onMark?:(at:N)=>void},
  graph: {label:string, nodes:(string|[name:string, paint:Paint])[], edges:[from:string, to:string, name?:string][], layout?:"flow"|"tree"|"ring"|"line"|"stack", directed?:boolean, mark?:string|string[], onPress?:(i:N)=>void},
  sequence: {label:string, actors:string[], messages:[from:string, to:string, text:string, kind?:"reply"|"note"][], mark?:N, onMark?:(i:N)=>void},
  tokens: {label:string, parts:[text:string, meaning:string, paint?:Paint][], mark?:N, onMark?:(i:N)=>void},
  steps: {label?:string, items:(string|[text:string, detail:string])[]} & ({mark?:N, onMark?:(i:N)=>void} | {checked:boolean[], onChange:(i:N, on:boolean, all:boolean[])=>void}),
  formula: {label?:string, lines?:string[], mark?:N},
  code: {label?:string, language:string, lines?:string[], mark?:N|N[], add?:N|N[], remove?:N|N[], start?:N}
}
A row is horizontal, a stack vertical. A box is a card. With onPress all of it is one button, so put only text or a drawing inside: a tile, a cell of a board, a swatch or a card to pick. Grid allows 1 to 8 columns, at most 4 for buttons on phones. Inputs, select, choice, metric, facts, table and chart are self closing. A choice shows 2 to 5 short options side by side. A time input holds minutes after midnight: 14:30 is 870. A chart has one finite number per label, 1 to 128 labels and at most 4 series. Mark is the position of the label to point out. With onMark the person slides along the chart to move it, which replaces a range for the variable on its axis. With onChange the person drags the first series between min and max, and all is its new list: onChange={(i, v, all) => setList(all)}. Parts of a fixed amount need total: the others make room. Chart the real amounts, never weights. A table has 1 to 8 columns, at most 64 rows, and a cell per column in every row. Its mark is the position of a row from 0, or a list of them, and onMark lets the person press a row. A cell written [value, tone] and a metric with a tone say good, warn, bad or info with a sign as well as a color. A metric's detail is one short line under its value. Facts has up to 32 rows. Text, button, note and badge children are plain text, strings or numbers, a badge up to 40 characters. A note's label is its bold first line. Details holds children like a stack, starts closed and keeps what the person does with it.
Only shapes, text and g go in svg. Make it 300 to 400 wide with all inside. No viewBox. Text needs x and y, centered at x unless anchor says where it starts or ends. Rotate turns it about that point. A g moves to x and y, turns by rotate in degrees about that point and scales all that is in it, so draw a part around 0,0 and place it with a g. Angles of sector and arc are degrees clockwise from the top. An arc is an open curve and runs back when to is below from. A path takes M L H V C S Q T A Z in d, and is a line unless it has a fill. Arrow puts a head at the end of a line, polyline, arc or path. Dash draws it broken. Use .map for repeated and && for conditional shapes. Label each pressable shape uniquely.
Meter, plot, timeline, graph, sequence, tokens and steps are self closing, each draws itself whole, to scale and with its own labels, and none goes inside an svg. Positions in their lists count from 0. A meter is one amount on its scale from min, 0 unless given, to max: zones color it up to each limit in turn, such as [[12, "good"], [15, "warn"], [20, "bad"]], and marks name places on it. With parts it is one bar of what makes up a whole, against max. A plot has two number axes that fit what is on it. Name each with its unit. A line is its points in order, an area the corners of a region, a dot one named point, a rule a limit right across at one value. Sample a curve at 24 or more points with Array.from. With mark, step and onMark the person slides along x. With handle and onDrag they move a point and you get its x and y. A timeline lays spans on one axis in the unit you name, or as times of day such as "14:30" with format "clock". Spans of one name share a row and a span without to is a moment. A graph places its nodes by layout and joins them by name: tree for what holds what, flow for what leads to what, ring for a cycle. Mark names a node or a path of them. A sequence is who tells whom, in order. Tokens takes one written string apart, every part of it in order with what it means, and a part with an empty meaning is only shown. With mark and onMark on a sequence, on tokens or on steps the person walks through it. Steps are things to do in order, each a short line or [line, detail]. With checked it is a checklist: onChange={(i, on, all) => setDone(all)}. A formula sets mathematics from plain typing between its tags or one line each in lines: <formula>{"Vs_turn = Vs * sqrt(n)"}</formula>, with x^2, a_1, sqrt(), fractions as (a)/(b), <= and pi. A code listing is the text between its tags as a template, <code language="python" mark={3}>{\`...\`}</code>, or lines when it holds a backtick. Mark, add and remove are line numbers from 1, and a changed line is the old one in remove and the new one in add.
To let the person drag a circle or rect, give it a label and onDrag, never onPress too, and keep it outside any g. It receives the new cx and cy, or x and y. Turn that back into the amount it is drawn from and round it. dragX and dragY are limits in drawing units; one alone sets the axis. Write a name beside each of several markers. Display is the amount in words. For several setters use a function declaration with separate statements. No comma expressions, typeof or object arguments.`;

export const extraLanguage = ` Additional allowed JavaScript: Math.sin, Math.cos, Math.tan, Math.atan2, Math.PI, Math.sqrt, Math.pow, Array(n).fill(value) and Array.from({length:n}, (_,i)=>value) for integer n from 0 through 512. A state binding may omit the setter.`;
