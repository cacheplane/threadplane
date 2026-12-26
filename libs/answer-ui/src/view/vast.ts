const raised = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/**
 * An amount with more zeros than a reader counts, as people write it:
 * 9.007 × 10¹⁵. Every other amount is the caller's to write.
 */
export function vast(value: number, figures = 4): string | undefined {
  const size = Math.abs(value);
  if (!Number.isFinite(value) || size === 0 || (size < 1e15 && size >= 1e-6)) return undefined;
  const [digits, tens] = value.toExponential(figures - 1).split('e');
  const power = tens.replace('+', '').replace('-', '⁻').replace(/\d/g, (d) => raised[Number(d)]);
  const front = String(Number(digits));
  return (front === '1' ? '' : front === '-1' ? '-' : front + ' × ') + '10' + power;
}
