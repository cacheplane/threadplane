const sources: Record<string, string> = {
  disabled: 'temperature',
  stepper: 'seats',
  saved: 'shipping',
  cut: 'stream',
};

export function answerFile(variant: string) {
  return (sources[variant] ?? variant) + '.md';
}
