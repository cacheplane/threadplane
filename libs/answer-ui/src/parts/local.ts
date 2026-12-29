import * as z from 'zod';

// References name one immutable version in a per-answer host allowlist.
const reference = z
  .string()
  .regex(/^[a-zA-Z0-9_.-]{1,80}@[a-zA-Z0-9_.-]{1,48}$/);
const name = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[^\p{Cc}\p{Cs}]+$/u)
  .refine((s) => s.trim() === s);
const amount = z.int().min(-1e9).max(1e9);
const distinct = (rows: [string, ...unknown[]][]) =>
  new Set(rows.map(([id]) => id)).size === rows.length;
const field = z.tuple([
  name,
  z.int().min(1).max(9999),
  name,
  z.union([z.string().max(512), z.number(), z.boolean(), z.null()]),
]);
const run = z.union([reference, z.array(field).max(128)]);
const expression = z
  .string()
  .max(256)
  .regex(/^[^\p{Cc}\p{Cs}\u2028\u2029]*$/u);
const percent = z.number().min(0).max(100);
const box = z
  .tuple([name, percent, percent, percent, percent])
  .refine(([, x, y, w, h]) => w > 0 && h > 0 && x + w <= 100 && y + h <= 100);
const from = z.string().min(1).max(2048);
const to = z.string().max(2048);
const coordinate = z.number().min(-10000).max(10000);
const vector = z.tuple([coordinate, coordinate, coordinate]);
const row = z.tuple([coordinate, coordinate, coordinate, coordinate]);

export const localFields = {
  lineage: {
    records: z
      .array(z.tuple([name, amount]))
      .max(128)
      .refine(distinct)
      .optional(),
    matches: z
      .array(z.tuple([name, name]))
      .max(128)
      .optional(),
  },
  equation: { original: expression.min(1), attempt: expression.optional() },
  traces: { before: run, after: run },
  edits: {
    original: z.string().max(8192).optional(),
    source: reference.optional(),
    changes: z
      .array(
        z.union([
          z.tuple([from, to]),
          z.tuple([from, to, z.int().min(1).max(8192)]),
        ])
      )
      .min(1)
      .max(24),
  },
  regions: {
    before: reference,
    after: reference.optional(),
    boxes: z.array(box).min(1).max(24),
  },
  slice: { offset: z.number().min(0).max(3).optional() },
  solid: {
    vertices: z.array(vector).min(4).max(12),
    matrix: z.array(row).length(3).optional(),
    plane: row.refine(([a, b, c]) => Math.hypot(a, b, c) >= 1e-8,
      'solid: give the cutting plane a nonzero normal').optional(),
  },
  counterexample: {
    sample: z
      .string()
      .regex(/^[AV]{0,8}$/)
      .optional(),
    limit: z.int().min(0).max(8).optional(),
    length: z.int().min(0).max(8).optional(),
    operation: z.enum(['take', 'drop']).optional(),
  },
  unicode: {
    original: z.string().max(256).regex(/^[^\p{Cs}]*$/u),
    limit: z.int().min(0).max(4096).optional(),
  },
  motion: {
    mode: z.enum(['position', 'velocity']),
    points: z.array(z.tuple([z.number().min(0).max(10000), z.number().min(-10000).max(10000)]))
      .min(2).max(12)
      // Decimal seconds one millisecond apart can round to adjacent floats at the boundary.
      .refine(points => points.every(([t], i) => i === 0 ||
        t - points[i - 1][0] >= 0.001 - Number.EPSILON * t),
        'Samples must be at least one millisecond apart'),
  },
  balance: {
    total: amount.nonnegative(),
    unit: name.optional(),
    solveFor: name.optional(),
    terms: z
      .array(z.tuple([name, z.int().min(1).max(10000), amount.nonnegative()]))
      .min(2)
      .max(8)
      .refine(distinct),
  },
};
export type LocalTag = keyof typeof localFields;

// No callbacks into the sandbox. The frame validator checks these literal
// inputs and the host owns all subsequent interaction.
export const localGuest = '()=>{}';

// Guest records prefix field names with $. Accept the named version of an
// edit, leaving the frame validator and the renderer one tuple format.
export const editsGuest = `rest=>{
  if(!Array.isArray(rest.changes)||rest.changes.length>24)return;
  rest.changes=rest.changes.map(change=>{
    if(!change||typeof change!=="object"||Array.isArray(change))return change;
    if(Object.keys(change).some(k=>!["$find","$replacement","$occurrence"].includes(k)))
      throw Error("edits: use find, replacement and optional occurrence");
    const pair=[change.$find,change.$replacement];
    if("$occurrence" in change)pair.push(change.$occurrence);
    return pair;
  });
}`;
