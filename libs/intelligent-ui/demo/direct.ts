// The recordings are generated from these prompts. Each behavior lives in the answer.
export const direct = {
  pad: {
    title: 'XY pad',
    prompt:
      'Build an XY pad. First child Pad({x,y,move}) returns SVG 320x200. Inside Pad define function handleKey(k) with five if statements. ArrowLeft calls move(x-20,y), ArrowRight move(x+20,y), ArrowUp move(x,y-20), ArrowDown move(x,y+20), Home move(160,100). Wire onKey={handleKey} on the SVG itself, and onPointer={(px,py)=>move(px,py)}. Draw a paper background, tint grid every 20 units via map, ink crosshair lines and a signal circle radius 10. Answer has x=160 and y=100 state. Define move(px,py) in Answer snapping to nearest 20 and clamping x to 20..300 and y to 20..180 independently. Second child row with x,y readouts and Center button. Last child static small hint.',
    hint: 'Press or drag anywhere on the grid. Focus the pad and use the arrow keys to move one grid step. Home centers the marker.',
  },
  trim: {
    title: 'Clip trimmer',
    prompt:
      'Build a clip trimmer. First child Trim component returns SVG 320x120. Draw a tint track from x=20 to 300, a signal rectangle spanning the selection, and two ink circle handles radius 13 at y=60 with stable labels In and Out. Initial x positions 80 and 240. Each circle has its own onPointer and onKey. Pass two numeric handlers moveIn and moveOut. Use onPointer={(x,y,phase)=>moveIn(x)} for In, and map ArrowLeft/ArrowRight to moveIn(inX-10) and moveIn(inX+10). Same pattern for Out. Snap to multiples of 10, constrain to [20,300] and enforce minimum separation 20. Second child row shows duration in seconds = (outX-inX)/10 and a Reset button. Last child static small hint. No timer.',
    hint: 'Drag the In and Out handles or focus either one and use Left and Right. Each step is one second. The clip must be at least two seconds long.',
  },
  triangle: {
    title: 'Triangle lab',
    prompt:
      'Build a triangle area lab. First child Triangle component returns SVG 320x200 with one signal polygon and three draggable ink circles radius 12 labelled A, B and C. Start at A(40,160), B(280,160), C(160,40). Each circle uses onPointer and onKey to move just that vertex. Define move(i,x,y) for numeric coordinates. Use onPointer={(x,y,p)=>move(i,x,y)} and map keys to move(i,x+dx,y+dy). Snap both coordinates to multiples of 10, clamp x=20..300 y=20..180. Arrow keys move the focused point by 10. Store state as two flat number arrays xs and ys. Update via map. Second child row shows the absolute triangle area via shoelace formula as plain digits and a Reset button. Last child small static hint. No timer.',
    hint: 'Drag any vertex or focus it and use the arrow keys. Move the top point through the base and watch how the area changes.',
  },
} as const;
export type Direct = keyof typeof direct;
