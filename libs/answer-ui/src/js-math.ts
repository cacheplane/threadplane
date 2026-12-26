// Deterministic ES2020 Math. Never derive this list from the host's globals.
export const mathConstants = [
  'E',
  'LN10',
  'LN2',
  'LOG10E',
  'LOG2E',
  'PI',
  'SQRT1_2',
  'SQRT2',
];
export const mathMethods = [
  'abs',
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atanh',
  'atan2',
  'cbrt',
  'ceil',
  'clz32',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'floor',
  'fround',
  'hypot',
  'imul',
  'log',
  'log1p',
  'log10',
  'log2',
  'max',
  'min',
  'pow',
  'round',
  'sign',
  'sin',
  'sinh',
  'sqrt',
  'tan',
  'tanh',
  'trunc',
];
const several = ['atan2', 'hypot', 'imul', 'max', 'min', 'pow'];
/** Those that a list can hand one entry each, as in `list.map(Math.round)`. */
export const mathOfOne = mathMethods.filter((name) => !several.includes(name));
/** The guest has its own `ceil`, which overlooks the noise of binary fractions. */
export const mathCall = (name: string) =>
  name === 'ceil' ? name : 'Math.' + name;
