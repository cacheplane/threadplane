import { vast } from './vast.js';

/** How amounts in one currency unit are written: the sign before the number, and what is left of the unit after it. */
export interface Money {
  /**
   * An amount without the rest of its unit: `-$9.50`. From 1,000 up it has no
   * cents, and below that two decimals unless it is whole. `exact`, for an
   * amount the reader sets, keeps every decimal of it.
   */
  write(value: number, exact?: boolean): string;
  /** The rest of the unit, as it stands after the number: ` per month`, `/h`, or nothing. */
  readonly after: string;
}

// `$`, `€`, `US$`, `CN¥` and the like, but `¢`, which follows its number.
const sign = '((?:[A-Z][A-Za-z]{0,2})?(?!¢)\\p{Sc})';
const thousands = '[kKMBT]|MM|mn|Mn|bn|Bn|tn|Tn';
// `$M` and `€ million` count millions, and so does `M€`.
const leading = new RegExp(`^${sign}(\\s?(?:(?:${thousands}|m)(?!\\p{L})|(?:thousand|million|billion|trillion)s?\\b))?(.*)$`, 'u');
const trailing = new RegExp(`^(${thousands})\\s?((?!¢)\\p{Sc})(.*)$`, 'u');

const formats = new Map<number, Intl.NumberFormat>();
function fixed(size: number, digits: number) {
  let format = formats.get(digits);
  if (!format)
    formats.set(
      digits,
      (format = new Intl.NumberFormat('en-US', { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits }))
    );
  return format.format(size);
}
const near = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** How many decimals an amount has, without its sign. */
function digitsOf(size: number, exact: boolean) {
  const own = [0, 1, 2, 3, 4].find((digits) => Math.abs(near(size, digits) - size) <= 1e-9 * Math.max(1, size));
  if (exact && own !== undefined) return own && Math.max(2, own);
  const cents = near(size, 2);
  // A price of a part of a cent would be another price with two decimals.
  if (Math.abs(cents - size) > 0.02 * size) return 2 - Math.floor(Math.log10(size));
  return Number.isInteger(cents) || (cents >= 1000 && !exact) ? 0 : 2;
}

/**
 * How to write amounts in a unit that is a currency, or nothing for any other
 * unit. `plain` writes a size counted in thousands or millions, as in `$M`,
 * which has no cents, and one from `most` up that the reader did not set.
 */
export function moneyIn(unit: string | undefined, plain: (size: number) => string, most = Infinity): Money | undefined {
  const text = unit?.trim() ?? '';
  const [, scaled, late, more] = trailing.exec(text) ?? [];
  const [, early, scale = '', rest = ''] = late ? ['', late, scaled, more] : leading.exec(text) ?? [];
  // `$000` counts thousands in digits, which would run into the amount.
  if (!early || /^\s*\d/.test(rest)) return undefined;
  const left = rest.trim().replace(/^\/\s+/, '/');
  return {
    write(value, exact = false) {
      const size = Math.abs(value);
      const figure = scale || (size >= most && !exact) ? plain(size) : vast(size) ?? fixed(size, digitsOf(size, exact));
      return (value < 0 && figure !== '0' ? '-' : '') + early + figure + scale;
    },
    after: left && !/^[/,]/.test(left) ? ' ' + left : left,
  };
}
