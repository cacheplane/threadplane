// Type notation is for the model to read. The generated file remains plain JSX.
export const typedProps = `Props (types for reference only):
type Paint = "ink" | "signal" | "muted" | "tint" | "paper" (background) | "#rrggbb"
type N = number
type Point = [N, N]
type Drag = { label: string, onDrag: (x:N, y:N) => void, dragX?: [min:N, max:N], dragY?: [min:N, max:N], display?: string }
type Press = { label: string, onPress: () => void }
type Fill = { fill:Paint, stroke?:Paint, strokeWidth?:N }
type Elements = {
  row: {}, stack: {}, grid: {columns:N},
  box: {fill?:Paint, label?:string, pressed?:boolean, disabled?:boolean, onPress?:()=>void},
  input: {label:string, disabled?:boolean} & (
    {type:"range", min:N, max:N, step?:N, value:N, display?:string, onChange:(n:N)=>void} |
    {type:"number", min?:N, max?:N, step?:N, value:N, onChange:(n:N)=>void} |
    {type:"text", value:string, onChange:(s:string)=>void, onEnter?:()=>void} |
    {type:"checkbox", checked:boolean, onChange:(v)=>void}),
  select: {label:string, options:string[], value:string, disabled?:boolean, onChange:(v)=>void},
  metric: {label:string, value:string|N},
  table: {label?:string, columns:string[], rows:(string|N)[][]},
  chart: {kind:"line"|"bar", label:string, unit?:string, labels:string[], mark?:N, onMark?:(i:N)=>void, onChange?:(i:N, value:N, all:N[])=>void, total?:N, min?:N, max?:N, step?:N} & ({values:N[]} | {series:[name:string, values:N[]][]}),
  button: {onPress:()=>void, label?:string, pressed?:boolean, disabled?:boolean},
  text: {size?:"large"|"small", tone?:"muted", x?:N, y?:N},
  svg: {width:N, height:N, label:string},
  rect: Fill & {x:N,y:N,width:N,height:N,rx?:N} & ({} | Drag | Press),
  circle: Fill & {cx:N,cy:N,r:N} & ({} | Drag | Press),
  ellipse: Fill & {cx:N,cy:N,rx:N,ry:N},
  line: {x1:N,y1:N,x2:N,y2:N,stroke:Paint,strokeWidth?:N},
  polyline: {points:Point[],stroke:Paint,strokeWidth?:N},
  polygon: Fill & {points:Point[]}
}
A row is horizontal, a stack vertical. A box is a card. With onPress all of it is one button, so put only text or a drawing inside: a tile, a cell of a board, a swatch or a card to pick. Grid allows 1 to 8 columns, at most 4 for buttons on phones. Inputs, select, metric, table and chart are self closing. A chart has one finite number per label, 1 to 128 labels and at most 4 series. Mark is the position of the label to point out. With onMark the person slides along the chart to move it, which replaces a range for the variable on its axis. With onChange the person drags the first series between min and max, and all is its new list: onChange={(i, v, all) => setList(all)}. Parts of a fixed amount need total: the others make room. Chart the real amounts, never weights. A table has 1 to 8 columns, at most 64 rows, and a cell per column in every row. Text and button children are plain text, strings or numbers.
Only shapes and text go in svg. Make it 300 to 400 wide with all inside. No viewBox, g or path. Text needs x and y, centered at x. Use .map for repeated and && for conditional shapes. Label each pressable shape uniquely.
To let the person drag a circle or rect, give it a label and onDrag, never onPress too. It receives the new cx and cy, or x and y. Turn that back into the amount it is drawn from and round it. dragX and dragY are limits in drawing units; one alone sets the axis. Write a name beside each of several markers. Display is the amount in words. For several setters use a function declaration with separate statements. No comma expressions, typeof or object arguments.`;

export const extraLanguage = ` Additional allowed JavaScript: Math.sin, Math.cos, Math.tan, Math.atan2, Math.PI, Math.sqrt, Math.pow, Array(n).fill(value) and Array.from({length:n}, (_,i)=>value) for integer n from 0 through 512. A state binding may omit the setter.`;
