export const morning = [8, 14, 10, 18, 12, 16, 9];
export const noon = [...morning.slice(0, -1), 21];

function spec(type: string, values: number[] | { $state: string }) {
  return {
    root: 'trend',
    elements: {
      trend: { type, props: { label: 'Delayed flights', values } },
    },
  };
}

const bars = spec('BarChart', morning);
const line = spec('LineChart', morning);
const bound = spec('BarChart', { $state: '/delays' });

export function dashboard(variant: string) {
  return {
    spec: variant === 'bars' ? bars : variant === 'line' ? line : bound,
    values: variant === 'noon' ? noon : morning,
  };
}
