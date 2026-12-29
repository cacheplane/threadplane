// Type notation is for the model to read. The generated file remains plain JSX.
export const propTypes = `Props (types for reference only):
type Paint = "ink" | "signal" | "muted" | "tint" | "paper" (background) | Tone | "#rrggbb"
type Tone = "good" | "warn" | "bad" | "info"
type N = number
type Point = [N, N]
type Pos = [bearing:N, range:N] | string | [from:string, bearing:N, range:N]
type Drag = { label: string, onDrag: (x:N, y:N) => void, dragX?: [min:N, max:N], dragY?: [min:N, max:N], display?: string }
type Press = { label: string, onPress: () => void }
type Look = { dash?:boolean|N, opacity?:N }
type Solid = Look & { fill:Paint, stroke?:Paint, strokeWidth?:N }
type Fill = Solid | (Look & { fill:"none", stroke:Paint, strokeWidth?:N })
type Stroke = Look & { stroke:Paint, strokeWidth?:N, arrow?:boolean|"start"|"both", cap?:"round" }
type Run = string | [operation:string,attempt:N,path:string,value:string|N|boolean|null][]`;

// One source for both the complete contract and per-turn subsets.
export const signatures = {
  unicode: `unicode: {original:string, limit?:N},`,
  motion: `motion: {mode:"position"|"velocity", points:Point[]},`,
  lineage: `lineage: {records?:[id:string,value:N][], matches?:[id:string,tag:string][]},`,
  equation: `equation: {original:string, attempt?:string},`,
  slice: `slice: {offset?:N},`,
  solid: `solid: {label?:string, vertices:[N,N,N][], matrix?:[N,N,N,N][], plane?:[a:N,b:N,c:N,d:N]},`,
  frames: `frames: {label?:string, calls:[name:string,line:N,locals:[string,string|N|boolean|null][]][], mark?:N, onMark?:(i:N)=>void},`,
  traces: `traces: {before:Run, after:Run},`,
  edits: `edits: {original?:string, source?:string, changes:[find:string,replacement:string,occurrence?:N][]},`,
  regions: `regions: {before:string, after?:string, boxes:[name:string,x:N,y:N,width:N,height:N][]},`,
  counterexample: `counterexample: {operation?:"take"|"drop", limit?:N, length?:N, sample?:string},`,
  balance: `balance: {total:N, unit?:string, solveFor?:string, terms:[name:string,count:N,value:N][]},`,
  row: `row: {}, stack: {}, grid: {columns:N},`,
  box: `box: {fill?:Paint, label?:string, pressed?:boolean, disabled?:boolean, onPress?:()=>void},`,
  details: `details: {label:string, open?:boolean},`,
  input: `input: {label:string, disabled?:boolean} & (
    {type:"range", min:N, max:N, step?:N, value:N, display?:string, onChange:(n:N)=>void} |
    {type:"number", min?:N, max?:N, step?:N, value:N, onChange:(n:N)=>void} |
    {type:"time", value:N, min?:N, max?:N, step?:N, onChange:(minutes:N)=>void} |
    {type:"text", value:string, onChange:(s:string)=>void, onEnter?:()=>void} |
    {type:"checkbox", checked:boolean, onChange:(v)=>void}),`,
  select: `select: {label:string, options:string[], value:string, disabled?:boolean, onChange:(v)=>void},`,
  choice: `choice: {label:string, options:string[], value:string, disabled?:boolean, onChange:(v)=>void},`,
  metric: `metric: {label:string, value:string|N, tone?:Tone, detail?:string},`,
  note: `note: {tone?:Tone, label?:string},`,
  badge: `badge: {tone?:Tone},`,
  facts: `facts: {label?:string, rows:[name:string, value:string|N][]},`,
  table: `table: {label?:string, columns:string[], rowKeys?:string[], rows:(string|N|[string|N, Tone])[][], strong?:N|string, mark?:N|string|(N|string)[], onMark?:(row:N)=>void},`,
  chart: `chart: {kind:"line"|"bar", label:string, unit?:string, labels:string[], mark?:N, onMark?:(i:N)=>void, onChange?:(i:N, value:N, all:N[])=>void, total?:N, min?:N, max?:N, step?:N} & ({values:N[]} | {series:[name:string, values:N[]][]}),`,
  button: `button: {onPress:()=>void, label?:string, pressed?:boolean, disabled?:boolean},`,
  text: `text: {size?:"large"|"small", tone?:"muted", x?:N, y?:N, anchor?:"start"|"end", rotate?:N, weight?:"bold", code?:boolean},`,
  svg: `svg: {width:N, height:N, label:string},`,
  g: `g: {x?:N, y?:N, rotate?:N, scale?:N, opacity?:N},`,
  rect: `rect: Fill & {x:N,y:N,width:N,height:N,rx?:N} & ({} | Drag | Press),`,
  circle: `circle: Fill & {cx:N,cy:N,r:N} & ({} | Drag | Press),`,
  ellipse: `ellipse: Fill & {cx:N,cy:N,rx:N,ry:N},`,
  sector: `sector: Solid & {cx:N,cy:N,r:N,inner?:N,from:N,to:N} & ({} | Press),`,
  polygon: `polygon: Fill & {points:Point[]},`,
  line: `line: Stroke & {x1:N,y1:N,x2:N,y2:N},`,
  polyline: `polyline: Stroke & {points:Point[]},`,
  arc: `arc: Stroke & {cx:N,cy:N,r:N,from:N,to:N},`,
  path: `path: Stroke & {d:string, fill?:Paint},`,
  meter: `meter: {label:string, unit?:string, max:N} & ({value:N, min?:N, display?:string, kind?:"bar"|"dial", zones?:[upTo:N, paint:Paint][], marks?:[at:N, name:string, paint?:Paint][]} | {parts:[name:string, amount:N, paint?:Paint][]}),`,
  plot: `plot: {label:string, x:string, y:string, lines?:[name:string, points:[N,N|null][], paint?:Paint][], areas?:[name:string, corners:Point[], paint?:Paint][], dots?:[name:string, x:N, y:N, paint?:Paint][], rules?:[name:string, axis:"x"|"y", value:N, paint?:Paint][], xMin?:N, xMax?:N, yMin?:N, yMax?:N, logX?:boolean, logY?:boolean, xTicks?:(N|[at:N, text:string])[], yTicks?:(N|[at:N, text:string])[]} & ({} | {mark:N, step:N, onMark:(x:N)=>void, gap?:[from:string, to:string, name?:string]} | {handle:Point, stepX:N, stepY:N, onDrag:(x:N, y:N)=>void}),`,
  timeline: `timeline: {label:string, spans:[name:string, from:N|string, to?:N|string, paint?:Paint, detail?:string][], unit?:string, format?:"clock"|"duration", ticks?:[at:N|string, name?:string][], mark?:N|string, step?:N, onMark?:(at:N|string)=>void},`,
  graph: `graph: {label:string, nodes:(string|[name:string, paint:Paint])[], edges:[from:string, to:string, name?:string][], layout?:"flow"|"tree"|"ring"|"line"|"stack", directed?:boolean, mark?:string|string[], onPress?:(i:N)=>void},`,
  sequence: `sequence: {label:string, actors:string[], messages:[from:string, to:string, text:string, kind?:"reply"|"note"][], mark?:N, onMark?:(i:N)=>void},`,
  tokens: `tokens: {label:string, parts:[text:string, meaning:string, paint?:Paint][], mark?:N, onMark?:(i:N)=>void},`,
  steps: `steps: {label?:string, items:(string|[text:string, detail:string])[]} & ({mark?:N, onMark?:(i:N)=>void} | {checked:boolean[], onChange:(i:N, on:boolean, all:boolean[])=>void}),`,
  formula: `formula: {label?:string, lines?:string[], mark?:N},`,
  code: `code: {label?:string, language:string, lines?:string[], mark?:N|N[], notes?:[line:N, explanation:string][], add?:N|N[], remove?:N|N[], skip?:string, start?:N},`,
  numberline: `numberline: {label:string, min:N, max:N, unit?:string, ticks?:[at:N, name:string][], interval?:[lo:N, hi:N, "[]"|"[)"|"(]"|"()"], mark?:N, step?:N, onMark?:(x:N)=>void},`,
  strip: `strip: {label?:string, fractions:[name:string, numerator:N, denominator:N][]},`,
  distribution: `distribution: {label:string, values:N[], kind:"histogram"|"box", width?:N, start?:N},`,
  map: `map: {label:string, unit?:string, places?:[name:string, at:Pos, kind?:"airport"|"vor"|"fix"|"aircraft"|"point"|"tower", heading?:N][], tracks?:[name:string, path:(Pos|["turn","left"|"right",radius:N])[] | ["hold", fix:Pos, inboundCourse:N, "left"|"right", legLength:N], style?:"solid"|"dash"|"ghost", paint?:Paint][], rings?:[at:Pos, radius:N, name?:string, paint?:Paint][], arcs?:[at:Pos, radius:N, from:N, to:N, name?:string, paint?:Paint][], rays?:[at:Pos, bearing:N, length?:N, name?:string, paint?:Paint][], sectors?:[at:Pos, radius:N, from:N, to:N, name?:string, paint?:Paint][], runways?:[at:Pos, heading:N, length?:N, number?:string][], wind?:[from:N, speed:N, unit?:string], span?:N, center?:Pos, move?:string, step?:N, onMove?:(bearing:N, range:N)=>void},`,
  compass: `compass: {label:string, needles?:[bearing:N, name:string, paint?:Paint, style?:"solid"|"dash"|"ghost"][], gap?:boolean, sectors?:[from:N, to:N, name:string, paint?:Paint][], winds?:([from:N, speed?:N, gust?:N]|string)[], strips?:[heading:N, number?:string][], parts?:boolean, limit?:N, mark?:string|boolean, up?:N, step?:N, onChange?:(degrees:N)=>void},`,
  vectors: `vectors: {label:string, unit?:string, arrows:[name:string, bearing:N, length:N, paint?:Paint, sense?:"to"|"from"][], sum?:string, resolve?:N, names?:[along:string, across:string], angle?:boolean, north?:boolean, step?:N, lengthStep?:N, onChange?:(bearing:N, length:N)=>void},`,
  runway: `runway: {label:string, name?:string, length:N, unit?:string, spans?:[from:N, to:N, name:string, paint?:Paint][], marks?:[at:N, name:string, paint?:Paint][], remaining?:boolean, margin?:N, displaced?:N, from?:"threshold", stopway?:N, clearway?:N, holdShort?:N, mark?:N, step?:N, onMark?:(at:N)=>void},`,
  cells: `cells: {label:string, items?:string|(string|N|null|[value:string|N|null, paint?:Paint|"mark"|"dim"|"hatch"|null, caption?:string])[], rows?:[name:string, items][], index?:boolean|N|string[]|"reverse", columns?:N, group?:N, ring?:boolean, pointers?:[at:N, name:string, paint?:Paint, row?:N][], spans?:[from:N, to:N, name:string, paint?:Paint, row?:N][], mark?:N[], dim?:N[], hatch?:N[], onPress?:(at:N, row:N, value:string)=>void},`,
  player: `player: {label?:string, step:N, count?:N, captions?:string[], play?:N, loop?:boolean, onChange:(step:N)=>void}`,
};

export const typedProps = `${propTypes}
type Elements = {
  ${Object.values(signatures).join('\n  ')}
}
A row is horizontal, a stack vertical. A box is a card. With onPress all of it is one button, so put only text or a drawing inside: a tile, a cell of a board, a swatch or a card to pick. Grid allows 1 to 8 columns, up to 12 for text and passive boxes, at most 4 for buttons on phones. Inputs, select, choice, metric, facts, table and chart are self closing. A choice shows 2 to 5 short options side by side. A time input holds minutes after midnight: 14:30 is 870. A chart has one finite number per label, 1 to 128 labels and at most 4 series. Mark is the position of the label to point out. With onMark the person slides along the chart to move it, which replaces a range for the variable on its axis. With onChange the person drags the first series between min and max, and all is its new list: onChange={(i, v, all) => setList(all)}. Parts of a fixed amount need total: the others make room. Chart the real amounts, never weights. A table has 1 to 8 columns, at most 64 rows, and a cell per column in every row. Its mark is the position of a row from 0, or a list of them, and onMark lets the person press a row. A cell written [value, tone] and a metric with a tone say good, warn, bad or info with a sign as well as a color. A metric's detail is one short line under its value. Facts has up to 32 rows. Text, button, note and badge children are plain text, strings or numbers, a badge up to 40 characters. A note's label is its bold first line. Details holds children like a stack, starts closed and keeps what the person does with it.
Only shapes, text and g go in svg. Make it 300 to 400 wide and at most 1.6 times as high, with all inside. Its label is not drawn. No viewBox. Text needs x and y, centered at x unless anchor says where it starts or ends. Its letters stand on y: add 4 to the middle of a shape to center it there. Code sets a command, a file name or an expression as code. Rotate turns it about that point. A g moves to x and y, turns by rotate in degrees about that point and scales all that is in it, so draw a part around 0,0 and place it with a g. Angles of sector and arc are degrees clockwise from the top. An arc is an open curve and runs back when to is below from. A path takes M L H V C S Q T A Z in d, and is a line unless it has a fill. Arrow puts a head at the end of a line, polyline, arc or path. Dash draws it broken. Use .map for repeated and && for conditional shapes. Label each pressable shape uniquely.
Meter, plot, timeline, graph, sequence, tokens and steps are self closing, each draws itself whole, to scale and with its own labels, and none goes inside an svg. Positions in their lists count from 0. A meter is one amount on its scale from min, 0 unless given, to max: zones color it up to each limit in turn, such as [[12, "good"], [15, "warn"], [20, "bad"]], and marks name places on it. With parts it is one bar of what makes up a whole, against max, and parts past max are marked as too much. A plot has two number axes that fit what is on it. Name each "Name (unit)", such as "Speed (kt)". For missing readings use [x,null] in plot lines to leave a gap. Keep measured zero numeric. A line is its points in order, an area the corners of a region, a dot one named point, a rule a limit right across at one value. Sample a curve at 24 or more points with Array.from. With mark, step and onMark the person slides along x. Ticks put the figures at the limits that matter. With handle and onDrag they move a point and you get its x and y. A timeline lays spans on one axis in the unit you name, as times of day such as "14:30" with format "clock", or as dates such as "2022-09-17" or "2022-09-17T09:30", every place of one timeline in one form. Dates get their own round ticks, step counts days and onMark gives the date as text. Spans of one name share a row and a span without to is a moment. A graph places its nodes by layout and joins them by name: tree for what holds what, with "L" or "R" as the name of an edge of a binary tree to put the child on that side, flow for what leads to what, ring for a cycle. Mark names a node or a path of them. A sequence is who tells whom, in order. Tokens takes one written string apart, every part of it in order with what it means, and a part with an empty meaning is only shown. With mark and onMark on a sequence, on tokens or on steps the person walks through it. Steps are things to do in order, each a short line or [line, detail]. With checked it is a checklist: onChange={(i, on, all) => setDone(all)}. A formula sets mathematics from plain typing between its tags or one line each in lines: <formula>{"Vs_turn = Vs * sqrt(n)"}</formula>, with x^2, a_1, sqrt(), fractions as (a)/(b), <= and pi. A code listing is the text between its tags as a template, <code language="python" mark={3}>{\`...\`}</code>, or lines when it holds a backtick. Mark, add, remove and skip are the lines as you write them, from 1, or from start if you give it, and a changed line is the old one in remove and the new one in add. The page keeps the person's own line numbers: use those in prose.
Map, compass, vectors, runway, cells and player are self closing too, draw themselves whole and to scale, and stay outside an svg. A map is seen from above, north up, to one scale in the unit you name. A Pos is [bearing, range] from the center, the name of a place, or [name, bearing, range] from that place, never latitude and longitude. A track is its positions in order, with ["turn", side, radius] between two of them, or one ["hold", fix, inboundCourse, side, legLength]. Rings, arcs, rays and sectors lie round a place, and a runway lies along its heading. With onMove the person drags the aircraft, or the place that move names, and you get its bearing and range from the center. A compass is a rose of true bearings: needles, sectors that run clockwise from from to to, winds by where they come from and runways by heading. Parts writes the headwind and the crosswind of the first wind at each end of the strips. Always give the gust when there is one, as [300, 15, 25] or "30015G25KT". Limit={12} also says which ends keep the crosswind within it, by the gust, and mark points out one end, or alone the best. Gap marks the angle between the first two needles, up puts a heading at the top, and with onChange the person turns the first needle. Vectors draws up to six arrows to one scale, bearings clockwise from the top, a wind with "from". Sum sets them tail to head and names the result. The bearing and the length are written for you, so name an arrow just "Heading". Resolve splits the first arrow along and across a bearing, called what names says. Angle marks the angle between the first arrow and the sum. The host works out and writes the sum, the two parts and the angle, so keep computed numbers out of the names. With onChange the person drags the head of the first arrow: give step and lengthStep. A runway is a strip to scale for distances along it, in ft unless unit says another: spans are bars from one distance to another, marks are named places, and remaining shows what is left after the last span, judged against margin, which up to 1 is a share of the distance used and above 1 a distance. With mark, step and onMark the person slides an aircraft along it. Cells is a row of equal boxes counted from 0: an array, a string split into its characters, the bits of a number in groups, and rows for several of them. Pointers stand under a cell with a name, spans bracket a run of cells, and mark, dim and hatch set cells apart. A player steps through something else you draw. Keep the step in state from 0, give count or one caption for each step, and draw the other parts from that step: keep the states in a list and read const [name, size] = states[step]. Play is the milliseconds a step lasts once the person presses Play. The host keeps that time, so write no clock for it.
To let the person drag a circle or rect, give it a label and onDrag, never onPress too, and keep it outside any g. It receives the new cx and cy, or x and y. Turn that back into the amount it is drawn from and round it. dragX and dragY are limits in drawing units; one alone sets the axis. Write a name beside each of several markers. Display is the amount in words. For several setters use a function declaration with separate statements. No comma expressions, typeof or object arguments.`;

export const extraLanguage = ` Additional allowed JavaScript: Math.sin, Math.cos, Math.tan, Math.atan2, Math.PI, Math.sqrt, Math.pow, Array(n).fill(value) and Array.from({length:n}, (_,i)=>value) for integer n from 0 through 512. A state binding may omit the setter.`;
