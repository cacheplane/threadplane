import { describe, expect, test } from 'vitest';
import { joinSheets, readSheet } from './lineage-data';

const input = (text: string, key = 0, value = 1) => ({ text, key, value });
const records = input('Key\tAmount\nA\t12\nB\t12');
const matches = input('ID\tLabel\nA\tred\nA\tred');

describe('a local inner join', () => {
  test('keeps both sides of a discrepancy even when the sums are equal', () => {
    const result = joinSheets(records, matches, 1);
    expect(result).toMatchObject({
      original: 24,
      perMatch: 24,
      once: 12,
      records: [
        {
          key: 'A',
          amount: 12,
          perMatch: 24,
          once: 12,
          matches: [
            { source: 2, label: 'red' },
            { source: 3, label: 'red' },
          ],
        },
        { key: 'B', amount: 12, perMatch: 0, once: 0, matches: [] },
      ],
    });
    const [first, second] = result.records[0].matches;
    expect(first.id).not.toBe(second.id);
    const next = joinSheets(records, matches, 2);
    expect(first.id).not.toBe(next.records[0].matches[0].id);
  });

  test('distinguishes records with the same amount from a distinct sum', () => {
    expect(
      joinSheets(records, input(matches.text + '\nB\tred'), 1)
    ).toMatchObject({
      original: 24,
      perMatch: 36,
      once: 24,
      distinct: 12,
    });
  });

  test('uses the chosen columns and exact keys, preserving unmatched rows and literal labels', () => {
    const data = input('Amount\tOther\tID\r\n-3\t\t01\r\n0\t\tB\r\n', 2, 0);
    const links = input(
      'Label\tID\n=1+1\t01\nRed\t1\nBlue\tb\nZero\tB\n',
      1,
      0
    );
    expect(joinSheets(data, links, 1)).toMatchObject({
      original: -3,
      perMatch: -3,
      once: -3,
      excluded: [
        { key: '1', source: 3 },
        { key: 'b', source: 4 },
      ],
      records: [
        { key: '01', matches: [{ key: '01', label: '=1+1' }] },
        { key: 'B', matches: [{ label: 'Zero' }] },
      ],
    });
  });

  test('allows a header without rows and computes the largest sum exactly', () => {
    expect(joinSheets(records, input('ID\tTag\n'), 1)).toMatchObject({
      original: 24,
      perMatch: 0,
      once: 0,
    });
    const many = input('ID\tTag' + '\nA\tred'.repeat(128));
    expect(
      joinSheets(input('Key\tUnits\nA\t1000000000'), many, 1).perMatch
    ).toBe(128000000000);
  });
});

describe('a spreadsheet selection', () => {
  test.each([
    ['Key\nA', /2.*columns/i],
    ['Key\tKey', /unique/i],
    ['Key\t', /header/i],
    ['Key\tAmount\nA\t4\t6', /row 2.*2 columns/i],
    ['Key\tAmount\nA\t4\n\n', /row 3/i],
    ['Key\tAmount' + '\nA\t1'.repeat(129), /128 rows/i],
    [Array.from({ length: 13 }, (_, i) => i).join('\t'), /12 columns/i],
    ['x'.repeat(65537), /65,536/],
    ['ID\tTag\nA\t' + 'x'.repeat(129), /128 characters/i],
  ] as const)('rejects invalid rectangle %#', (text, message) => {
    expect(() => readSheet(text, 'Records')).toThrow(message);
  });

  test.each([
    '',
    ' 1',
    '3.14',
    '1e3',
    '=1+1',
    '1,000',
    '1000000001',
    '-1000000001',
  ])('rejects an ambiguous or unsupported amount %j', (amount) => {
    expect(() => joinSheets(input('ID\tN\nA\t' + amount), matches, 1)).toThrow(
      /Records row 2.*integer/i
    );
  });

  test('identifies unusable columns, duplicate primary keys and blank or padded keys', () => {
    expect(() => joinSheets({ ...records, value: 0 }, matches, 1)).toThrow(
      /different columns/i
    );
    expect(() => joinSheets(records, { ...matches, key: 2 }, 1)).toThrow(
      /column/i
    );
    expect(() =>
      joinSheets(input(records.text + '\nA\t4'), matches, 1)
    ).toThrow(/row 4.*duplicate/i);
    expect(() => joinSheets(records, input('ID\tTag\n\tred'), 1)).toThrow(
      /Matches row 2.*key/i
    );
    expect(() => joinSheets(records, input('ID\tTag\nA\t'), 1)).toThrow(
      /row 2.*label/i
    );
    expect(() => joinSheets(input('ID\tN\nA \t2'), matches, 1)).toThrow(
      /row 2.*key/i
    );
  });
});
