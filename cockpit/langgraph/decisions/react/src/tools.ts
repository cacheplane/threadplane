import type { PlainValue } from '@threadplane/core';
import type { FunctionTool } from '@threadplane/core/tools';

/** The component names, in the order the model is told about them. */
export const CATALOG = ['weather_card', 'flight_status', 'departures_board', 'airport_info'] as const;
export type ComponentName = (typeof CATALOG)[number];

export interface WeatherCardProps {
  airport: string;
  temperatureC: number;
  conditions: string;
  windKts: number;
}
export interface FlightStatusProps {
  flight: string;
  origin: string;
  destination: string;
  scheduled: string;
  estimated: string;
  gate: string;
}
export interface Departure {
  flight: string;
  destination: string;
  time: string;
}
export interface DeparturesBoardProps {
  airport: string;
  departures: Departure[];
}
export interface AirportInfoProps {
  code: string;
  name: string;
  city: string;
  elevationFt: number;
  runways: number;
}
/** One component a tool call displayed, with the arguments it was called with. */
export type ShownComponent = { readonly id: string } & (
  | { readonly component: 'weather_card'; readonly props: Readonly<WeatherCardProps> }
  | { readonly component: 'flight_status'; readonly props: Readonly<FlightStatusProps> }
  | { readonly component: 'departures_board'; readonly props: Readonly<DeparturesBoardProps> }
  | { readonly component: 'airport_info'; readonly props: Readonly<AirportInfoProps> }
);
export interface DecisionsSnapshot {
  readonly shown: readonly ShownComponent[];
}

function invalid(): never {
  throw new Error('Invalid tool arguments.');
}
/** A plain record with no field outside `keys`. */
function argumentsRecord(value: unknown, keys: readonly string[]): object {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) invalid();
  if (Object.keys(value).some((key) => !keys.includes(key))) invalid();
  return value;
}
/** An own data field; accessors are never read. */
function field(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) invalid();
  return descriptor.value;
}
function text(value: object, key: string): string {
  const entry = field(value, key);
  return typeof entry === 'string' ? entry : invalid();
}
function number(value: object, key: string): number {
  const entry = field(value, key);
  return typeof entry === 'number' && Number.isFinite(entry) ? entry : invalid();
}

const weatherKeys = ['airport', 'temperatureC', 'conditions', 'windKts'];
const flightKeys = ['flight', 'origin', 'destination', 'scheduled', 'estimated', 'gate'];
const departureKeys = ['flight', 'destination', 'time'];
const departuresKeys = ['airport', 'departures'];
const airportKeys = ['code', 'name', 'city', 'elevationFt', 'runways'];

function weatherCard(input: unknown): WeatherCardProps {
  const record = argumentsRecord(input, weatherKeys);
  return {
    airport: text(record, 'airport'), temperatureC: number(record, 'temperatureC'),
    conditions: text(record, 'conditions'), windKts: number(record, 'windKts'),
  };
}
function flightStatus(input: unknown): FlightStatusProps {
  const record = argumentsRecord(input, flightKeys);
  return {
    flight: text(record, 'flight'), origin: text(record, 'origin'),
    destination: text(record, 'destination'), scheduled: text(record, 'scheduled'),
    estimated: text(record, 'estimated'), gate: text(record, 'gate'),
  };
}
function departuresBoard(input: unknown): DeparturesBoardProps {
  const record = argumentsRecord(input, departuresKeys);
  const airport = text(record, 'airport');
  const list = field(record, 'departures');
  if (!Array.isArray(list)) invalid();
  const departures = Array.from(list as unknown[], (entry): Departure => {
    const row = argumentsRecord(entry, departureKeys);
    return Object.freeze({
      flight: text(row, 'flight'), destination: text(row, 'destination'), time: text(row, 'time'),
    });
  });
  return { airport, departures: Object.freeze(departures) as Departure[] };
}
function airportInfo(input: unknown): AirportInfoProps {
  const record = argumentsRecord(input, airportKeys);
  return {
    code: text(record, 'code'), name: text(record, 'name'), city: text(record, 'city'),
    elevationFt: number(record, 'elevationFt'), runways: number(record, 'runways'),
  };
}

function parameters(properties: Record<string, PlainValue>, required: readonly string[]): PlainValue {
  return { type: 'object', properties, required, additionalProperties: false };
}
const string = { type: 'string' };
const numeric = { type: 'number' };
const aborted = () => new DOMException('Client tool cancelled.', 'AbortError');

/**
 * The four view components as client tools, and the list of those shown.
 * Each is terminal (`followUp: false`): the component is the answer.
 */
export function createDecisionsController() {
  let snapshot: DecisionsSnapshot = Object.freeze({ shown: Object.freeze([]) });
  const listeners = new Set<() => void>();
  let sequence = 0;
  let disposed = false;
  function active(signal: AbortSignal) {
    if (disposed || signal.aborted) throw aborted();
  }
  function show(entry: Omit<ShownComponent, 'id'>, signal: AbortSignal) {
    active(signal);
    const row = Object.freeze({ id: `component-${++sequence}`, ...entry }) as ShownComponent;
    snapshot = Object.freeze({ shown: Object.freeze([...snapshot.shown, row]) });
    for (const notify of listeners) notify();
    active(signal);
    return { shown: true };
  }
  const tools = Object.freeze({
    weather_card: {
      description: 'Current weather at one airport: temperature, conditions and wind.',
      parameters: parameters(
        { airport: string, temperatureC: numeric, conditions: string, windKts: numeric },
        weatherKeys,
      ),
      followUp: false,
      async handler(input: WeatherCardProps, { signal }) {
        active(signal);
        const props = Object.freeze(weatherCard(input));
        return show({ component: 'weather_card', props }, signal);
      },
    } satisfies FunctionTool<WeatherCardProps, { shown: boolean }>,
    flight_status: {
      description: 'The status of one flight: route, scheduled and estimated times, and gate.',
      parameters: parameters(
        {
          flight: string, origin: string, destination: string,
          scheduled: string, estimated: string, gate: string,
        },
        flightKeys,
      ),
      followUp: false,
      async handler(input: FlightStatusProps, { signal }) {
        active(signal);
        const props = Object.freeze(flightStatus(input));
        return show({ component: 'flight_status', props }, signal);
      },
    } satisfies FunctionTool<FlightStatusProps, { shown: boolean }>,
    departures_board: {
      description: 'A list of the next departures from one airport.',
      parameters: parameters(
        {
          airport: string,
          departures: {
            type: 'array',
            items: parameters({ flight: string, destination: string, time: string }, departureKeys),
          },
        },
        departuresKeys,
      ),
      followUp: false,
      async handler(input: DeparturesBoardProps, { signal }) {
        active(signal);
        const props = Object.freeze(departuresBoard(input));
        return show({ component: 'departures_board', props }, signal);
      },
    } satisfies FunctionTool<DeparturesBoardProps, { shown: boolean }>,
    airport_info: {
      description: 'Facts about one airport: name, city, elevation and runways.',
      parameters: parameters(
        { code: string, name: string, city: string, elevationFt: numeric, runways: numeric },
        airportKeys,
      ),
      followUp: false,
      async handler(input: AirportInfoProps, { signal }) {
        active(signal);
        const props = Object.freeze(airportInfo(input));
        return show({ component: 'airport_info', props }, signal);
      },
    } satisfies FunctionTool<AirportInfoProps, { shown: boolean }>,
  });
  return Object.freeze({
    tools,
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      if (disposed) return () => undefined;
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
    },
  });
}
