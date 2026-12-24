// Type notation is for the model to read. The generated file remains plain JSX.
export const typedProps = `Primitive prop signatures (reference only, never emit types):
type Paint = "ink" | "signal" | "muted" | "tint" | "paper"
type Point = [number, number]
type Key = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End" | "Escape" | "Enter" | " "
type Drag = { label: string, onPointer: (x:number, y:number, phase:"down"|"move"|"up"|"cancel") => void, onKey: (key:Key) => void }
type Hit = {} | Drag | { label: string, onPress: () => void }
type Elements = {
  row: {}, stack: {}, box: {}, grid: {columns:number},
  input: {label:string, disabled?:boolean} & (
    {type:"range", min:number, max:number, step?:number, value:number, onChange:(n:number)=>void} |
    {type:"checkbox", checked:boolean, onChange:(v:boolean)=>void}),
  button: {onPress:()=>void, label?:string, pressed?:boolean, disabled?:boolean},
  text: {size?:"large"|"small", tone?:"muted", x?:number, y?:number},
  svg: {width:number, height:number, label:string} & ({} | Drag),
  rect: {x:number,y:number,width:number,height:number,rx?:number,fill:Paint} & Hit,
  circle: {cx:number,cy:number,r:number,fill:Paint} & Hit,
  line: {x1:number,y1:number,x2:number,y2:number,stroke:Paint,strokeWidth?:number},
  polyline: {points:Point[],stroke:Paint,strokeWidth?:number},
  polygon: {points:Point[],fill:Paint,stroke?:Paint,strokeWidth?:number}
}
Row is horizontal, stack is vertical and box adds padding. Grid allows 1 to 8 columns, at most 4 for buttons on phones. Inputs are self closing, integer ranges include label and value. No event objects. Text and button children are plain text and expressions only.
Only shapes and positioned text go inside svg. Coordinates are positive within its dimensions. No viewBox, g or path. Points are pairs, never strings. SVG text needs x and y and is centered at x. Use .map for repeated shapes, && for conditional shapes. Give each pressable shape a unique label and show selected values in separate text below the drawing.
For dragging, use both handlers on one labelled target, never onPress there. The drawing helper returns only svg. Keep order and labels stable. Host handles focus and capture. Pointer coordinates are absolute integers from top left of enclosing SVG. Down and move update immediately. Separate numeric movement from key handlers. Use same constraints for both and clamp each axis independently. No repeated controls inside the drawing. Use ordinary function declarations with braces and separate statements for multiple setters. No comma expressions, typeof, object arguments or switches.`;

export const extraLanguage = ` Additional allowed JavaScript: Math.sin, Math.cos, Math.tan, Math.atan2, Math.PI, Math.sqrt, Math.pow, Array(n).fill(value) and Array.from({length:n}, (_,i)=>value) for integer n from 0 through 512. A state binding may omit the setter.`;
