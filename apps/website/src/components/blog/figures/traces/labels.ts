/** How the traces post names each airport: "Portland, Maine (PWM)". */
const CITY = { PWM: 'Portland, Maine', PDX: 'Portland, Oregon' } as const;

export type Airport = keyof typeof CITY;

export function airportName(code: Airport): string {
  return `${CITY[code]} (${code})`;
}

/** "19:10" → "7:10 pm", as the post writes times. */
export function clockTime(hhmm: string): string {
  const [hours, minutes] = hhmm.split(':').map(Number);
  const suffix = hours >= 12 ? 'pm' : 'am';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}
