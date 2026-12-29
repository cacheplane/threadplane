/** A fifth of the threads, chosen by their names alone, so the choice never moves. */
export function isHeld(id: string) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 5 === 0;
}
