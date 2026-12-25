import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG, createDecisionsController } from './tools';

/** The catalog the Python graph's tests send, so both sides declare the same tools. */
const declared = JSON.parse(readFileSync(
  join(import.meta.dirname, '../../python/tests/client_tools.json'), 'utf8',
)) as { name: string; description: string; parameters: unknown }[];
const context = () => ({ signal: new AbortController().signal });
const valid = {
  weather_card: { airport: 'SFO', temperatureC: 18, conditions: 'Fog', windKts: 12 },
  flight_status: {
    flight: 'TP 101', origin: 'SFO', destination: 'SEA',
    scheduled: '09:10', estimated: '09:25', gate: 'B7',
  },
  departures_board: {
    airport: 'SFO',
    departures: [{ flight: 'TP 101', destination: 'SEA', time: '09:10' }],
  },
  airport_info: { code: 'SFO', name: 'San Francisco International', city: 'San Francisco', elevationFt: 13, runways: 4 },
} as const;
type Name = (typeof CATALOG)[number];
const call = (name: Name, input: unknown) =>
  createDecisionsController().tools[name].handler(input as never, context());

describe('decision components as client tools', () => {
  it('declares the catalog the graph expects, in order', () => {
    const { tools } = createDecisionsController();
    expect(Object.keys(tools)).toEqual([...CATALOG]);
    expect(CATALOG).toEqual(declared.map((tool) => tool.name));
    for (const { name, description, parameters } of declared) {
      const tool = tools[name as Name];
      expect(tool.description).toBe(description);
      expect(tool.parameters).toEqual(parameters);
      expect(tool.followUp).toBe(false);
    }
  });

  it.each(CATALOG)('%s appends one entry to shown and returns shown: true', async (name) => {
    const controller = createDecisionsController();
    const result = await controller.tools[name].handler(valid[name] as never, context());
    expect(result).toEqual({ shown: true });
    const { shown } = controller.getSnapshot();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toEqual({ id: expect.any(String), component: name, props: valid[name] });
    expect(Object.isFrozen(shown)).toBe(true);
  });

  it('keeps earlier entries and gives each a distinct id', async () => {
    const controller = createDecisionsController();
    await controller.tools.weather_card.handler(valid.weather_card, context());
    const first = controller.getSnapshot().shown[0];
    await controller.tools.airport_info.handler(valid.airport_info, context());
    const { shown } = controller.getSnapshot();
    expect(shown.map((entry) => entry.component)).toEqual(['weather_card', 'airport_info']);
    expect(shown[0]).toBe(first);
    expect(shown[1].id).not.toBe(first.id);
  });

  it.each(CATALOG.flatMap((name) => {
    const input: Record<string, unknown> = valid[name];
    const [first, second] = Object.keys(input);
    const { [first]: _dropped, ...missing } = input;
    return [
      [name, 'a missing field', missing],
      [name, 'a mistyped field', { ...input, [second]: typeof input[second] === 'string' ? 42 : 'forty-two' }],
      [name, 'an unknown field', { ...input, extra: 'not declared' }],
    ] as const;
  }))('%s rejects %s', async (name, _case, input) => {
    const controller = createDecisionsController();
    await expect(controller.tools[name].handler(input as never, context())).rejects.toThrow('Invalid tool arguments.');
    expect(controller.getSnapshot().shown).toEqual([]);
  });

  it.each([
    ['not an object', null],
    ['an array', []],
    ['a non-finite number', { ...valid.weather_card, windKts: Number.NaN }],
    ['a departure that is not a record', { ...valid.departures_board, departures: ['TP 101'] }],
    ['a departure with an unknown field', { ...valid.departures_board, departures: [{ ...valid.departures_board.departures[0], gate: 'B7' }] }],
    ['a departure with a missing field', { airport: 'SFO', departures: [{ flight: 'TP 101', time: '09:10' }] }],
  ])('rejects %s', async (_case, input) => {
    const name: Name = input && 'departures' in input ? 'departures_board' : 'weather_card';
    await expect(call(name, input)).rejects.toThrow('Invalid tool arguments.');
  });

  it('copies the arguments, so later changes to them do not reach shown', async () => {
    const controller = createDecisionsController();
    const input = { airport: 'SFO', departures: [{ flight: 'TP 101', destination: 'SEA', time: '09:10' }] };
    await controller.tools.departures_board.handler(input, context());
    input.departures[0].destination = 'Changed';
    expect(controller.getSnapshot().shown[0]).toMatchObject({ props: valid.departures_board });
  });

  it('an aborted call and a disposed controller show nothing', async () => {
    const abort = new AbortController();
    abort.abort();
    const controller = createDecisionsController();
    await expect(controller.tools.weather_card.handler(valid.weather_card, { signal: abort.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    controller.dispose();
    await expect(controller.tools.weather_card.handler(valid.weather_card, context()))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(controller.getSnapshot().shown).toEqual([]);
  });
});
