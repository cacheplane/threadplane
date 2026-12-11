import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod/v4';
import { deriveJsonSchema } from './to-json-schema';
import type { StandardSchemaV1 } from '@threadplane/angular/render';

describe('deriveJsonSchema()', () => {
  it('converts a Zod object schema to JSON Schema', () => {
    const schema = z.object({
      city: z.string(),
      days: z.number().optional(),
    });
    const result = deriveJsonSchema('get_weather', schema);

    expect(result).toMatchObject({
      type: 'object',
      properties: {
        city: { type: 'string' },
      },
    });
    // days is optional — it should appear in properties but not in required
    expect((result['properties'] as Record<string, unknown>)['days']).toBeDefined();
  });

  it('returns a plain object (not a Zod instance)', () => {
    const schema = z.object({ foo: z.boolean() });
    const result = deriveJsonSchema('test', schema);
    expect(typeof result).toBe('object');
    expect(result).not.toBeNull();
    // Must not be the schema itself
    expect(result).not.toBe(schema);
  });

  it('matches zod\'s own converter for the same schema', async () => {
    const { toJSONSchema } = await import('zod/v4');
    const schema = z.object({
      city: z.string().describe('City name'),
      days: z.number().int().min(1).optional(),
      units: z.enum(['metric', 'imperial']),
    });

    expect(deriveJsonSchema('get_weather', schema)).toEqual(toJSONSchema(schema));
  });

  it('converts a validator that implements Standard JSON Schema and is not Zod', () => {
    const jsonSchema = { type: 'object', properties: { city: { type: 'string' } } };
    const input = vi.fn(() => jsonSchema);
    const schema = {
      '~standard': {
        version: 1,
        vendor: 'x',
        validate: (v: unknown) => ({ value: v }),
        jsonSchema: { input },
      },
    } as unknown as StandardSchemaV1;

    expect(deriveJsonSchema('get_weather', schema)).toBe(jsonSchema);
    expect(input).toHaveBeenCalledWith({ target: 'draft-2020-12' });
  });

  it('throws an Error containing the tool name when the schema cannot describe itself', () => {
    // A Standard Schema validator with neither a toJSONSchema() method nor
    // Standard JSON Schema: what a zod 3.25 / 4.0 / 4.1 schema looks like.
    const fakeSchema = {
      '~standard': { version: 1, vendor: 'x', validate: (v: unknown) => ({ value: v }) },
    } as unknown as StandardSchemaV1;

    expect(() => deriveJsonSchema('bad', fakeSchema)).toThrowError(/client tool "bad"/);
  });

  it('the thrown error message says which validators work', () => {
    const fakeSchema = {
      '~standard': { version: 1, vendor: 'x', validate: (v: unknown) => ({ value: v }) },
    } as unknown as StandardSchemaV1;

    expect(() => deriveJsonSchema('my_tool', fakeSchema)).toThrowError(/zod 4\.2 or later/);
    expect(() => deriveJsonSchema('my_tool', fakeSchema)).toThrowError(/Standard JSON Schema/);
  });

  it('names the tool and keeps the cause when the schema\'s own converter throws', () => {
    const schema = {
      toJSONSchema: () => {
        throw new Error('unrepresentable type');
      },
    } as unknown as StandardSchemaV1;

    expect(() => deriveJsonSchema('broken', schema)).toThrowError(
      /client tool "broken".*unrepresentable type/,
    );
  });

  it('rejects a converter that returns something other than an object', () => {
    const schema = { toJSONSchema: () => 'nope' } as unknown as StandardSchemaV1;

    expect(() => deriveJsonSchema('odd', schema)).toThrowError(/client tool "odd"/);
  });
});
