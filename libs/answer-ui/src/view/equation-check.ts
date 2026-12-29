/** (ax + b) / d. Keep one denominator per expression and reduce only for display. */
interface Linear {
  a: bigint;
  b: bigint;
  d: bigint;
}

const add = (left: Linear, right: Linear, sign: bigint): Linear => ({
  a: left.a * right.d + sign * right.a * left.d,
  b: left.b * right.d + sign * right.b * left.d,
  d: left.d * right.d,
});

interface Equation {
  left: Linear;
  right: Linear;
  text: string;
}
const unfinished =
  'Finish the equation with a value or expression on each side of =.';
const unsupported =
  'Use a linear equation in x with numbers, parentheses and +, −, × or ÷.';

/** Only mathematical tokens are read. Every character, including spaces, counts towards the work bound. */
function parse(source: string): Equation | string {
  if (source.length > 256) return 'Use at most 256 characters per line.';
  if (!source.trim()) return 'Enter a linear equation in x to check your step.';
  const tokens =
    source
      .replaceAll('−', '-')
      .replace(/[×·⋅]/g, '*')
      .replaceAll('÷', '/')
      .match(/\d*\.\d+|\d+|\S/g) ?? [];
  let at = 0;
  function take(sign: string) {
    if (tokens[at] !== sign) return false;
    at++;
    return true;
  }
  function expect(sign: string) {
    if (!take(sign))
      throw new SyntaxError(at === tokens.length ? unfinished : unsupported);
  }
  function factor(): Linear {
    const negative = take('-');
    if (!negative) take('+');
    const token = tokens[at];
    let value: Linear;
    if (take('(')) {
      value = sum();
      expect(')');
    } else if (take('x')) {
      value = { a: 1n, b: 0n, d: 1n };
    } else {
      if (!token || (token === '.' && at === tokens.length - 1))
        throw new SyntaxError(unfinished);
      if (!/\d/.test(token)) throw new SyntaxError(unsupported);
      at++;
      const places = token.split('.')[1]?.length ?? 0;
      value = {
        a: 0n,
        b: BigInt(token.replace('.', '')),
        d: 10n ** BigInt(places),
      };
    }
    return negative ? { ...value, a: -value.a, b: -value.b } : value;
  }
  function product(): Linear {
    let term = factor();
    let divided = false;
    for (;;) {
      const implicit = tokens[at] === 'x' || tokens[at] === '(';
      if (implicit && divided)
        throw new SyntaxError(
          'Use parentheses to make the division clear, as in (1/2)x.'
        );
      divided = take('/');
      if (!implicit && !divided && !take('*')) return term;
      const next = factor();
      if (divided) {
        if (next.a || !next.b)
          throw new SyntaxError('Divide only by a nonzero constant.');
        term = { a: term.a * next.d, b: term.b * next.d, d: term.d * next.b };
      } else {
        if (term.a && next.a) throw new SyntaxError(unsupported);
        term = {
          a: term.a * next.b + term.b * next.a,
          b: term.b * next.b,
          d: term.d * next.d,
        };
      }
    }
  }
  function sum(): Linear {
    let value = product();
    while (tokens[at] === '+' || tokens[at] === '-') {
      const sign = tokens[at++] === '+' ? 1n : -1n;
      value = add(value, product(), sign);
    }
    return value;
  }
  try {
    const left = sum();
    expect('=');
    const right = sum();
    if (at !== tokens.length) return unsupported;
    return { left, right, text: tokens.join('') };
  } catch (error) {
    if (error instanceof SyntaxError) return error.message;
    throw error;
  }
}

interface Fraction {
  n: bigint;
  d: bigint;
}
function fraction({ n, d }: Fraction) {
  let a = n;
  let b = d;
  while (b) [a, b] = [b, a % b];
  const gcd = d / a < 0n ? -a : a;
  return d === gcd ? String(n / gcd) : String(n / gcd) + '/' + String(d / gcd);
}
function solve({ left, right }: Equation): Fraction | 'all' | 'none' {
  const { a, b } = add(left, right, -1n);
  if (!a) return b ? 'none' : 'all';
  return { n: -b, d: a };
}
function atValue(eq: Equation, x: Fraction) {
  const at = ({ a, b, d }: Linear) =>
    fraction({ n: a * x.n + b * x.d, d: d * x.d });
  const left = at(eq.left);
  const right = at(eq.right);
  return left + (left === right ? ' = ' : ' ≠ ') + right;
}

/** Only infer a method for an explicit n(x ± c) → nx ± k edit with an unchanged other side. */
function distribution(before: Equation, after: Equation, same: boolean) {
  const [lhs, rhs] = before.text.split('=');
  const [next, other] = after.text.split('=');
  const match = /^(-?\d+)\*?\(x([+-])(\d+)\)$/.exec(lhs);
  if (!match || other !== rhs) return undefined;
  const [, factor, sign, term] = match;
  const expanded = next.replace('*x', 'x');
  if (expanded === factor + 'x' + sign + term && before.left.b !== after.left.b)
    return (
      'The ' +
      factor +
      ' also multiplies the ' +
      term +
      ' inside the parentheses.'
    );
  // Two contradictions can share an empty solution set but have different left sides.
  if (
    same &&
    /^-?\d+x[+-]\d+$/.test(expanded) &&
    before.left.a === after.left.a &&
    before.left.b === after.left.b
  )
    return 'You distributed the ' + factor + ' to both terms.';
  return undefined;
}

/** An x coefficient suggests an integer divisor. Prove the same scale
 * for both complete expressions at every x. */
function division(before: Equation, after: Equation) {
  const side = before.left.a ? 'left' : 'right';
  const numerator = before[side].a * after[side].d;
  const denominator = after[side].a * before[side].d;
  if (!denominator || numerator % denominator) return undefined;
  const divisor = numerator / denominator;
  if (divisor >= -1n && divisor <= 1n) return undefined;
  const scaled = (from: Linear, to: Linear) =>
    from.a * to.d === divisor * to.a * from.d &&
    from.b * to.d === divisor * to.b * from.d;
  if (scaled(before.left, after.left) && scaled(before.right, after.right))
    return 'Dividing both sides by ' + divisor + ' gives this line.';
  return undefined;
}

interface Check {
  message: string;
  equivalent?: boolean;
  example?: { x: string; original: string; attempt: string };
}

/** Compare the complete solution sets. Only an explicit request reveals the distinguishing value. */
export function checkEquation(original: string, attempt: string): Check {
  const before = parse(original);
  if (typeof before === 'string')
    return { message: 'Check the original equation. ' + before };
  const after = parse(attempt);
  if (typeof after === 'string') return { message: after };

  const a = solve(before);
  const b = solve(after);
  const equivalent =
    a === b ||
    (typeof a === 'object' && typeof b === 'object' && a.n * b.d === b.n * a.d);
  const hint =
    distribution(before, after, equivalent) ??
    (equivalent && typeof a === 'object' ? division(before, after) : undefined);
  if (equivalent) {
    const detail =
      a === 'all'
        ? 'Every value of x satisfies both equations.'
        : a === 'none'
        ? 'Neither equation has a solution.'
        : hint
        ? ''
        : 'Both equations have the same solutions.';
    return {
      equivalent,
      message: ['Equivalent.', detail, hint].filter(Boolean).join(' '),
    };
  }

  // Against an identity, choose a non-solution of the other line. Otherwise use
  // the original root (or the attempted root if the original has no solutions).
  let x: Fraction;
  if (a === 'all' || b === 'all') {
    const other = a === 'all' ? b : a;
    x = { n: typeof other === 'object' && !other.n ? 1n : 0n, d: 1n };
  } else if (typeof a === 'object') x = a;
  else if (typeof b === 'object') x = b;
  else throw new Error('Expected different solution sets');
  return {
    equivalent,
    message:
      hint ?? 'This changes the solutions. Check what you did to each side.',
    example: {
      x: fraction(x),
      original: atValue(before, x),
      attempt: atValue(after, x),
    },
  };
}
