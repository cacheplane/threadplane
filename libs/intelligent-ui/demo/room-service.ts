import {
  createWorkflow,
  lightweight,
  type Interpreter,
  type WorkflowSnapshot,
} from '../src/effects';

type Quote = { rooms: number; people: number; available: boolean };
type Hold = { quote: Quote; expiresAt: number };
export type RoomState = WorkflowSnapshot<Quote, Hold>;

export async function roomInterpreter(useEffect: boolean) {
  if (!useEffect) return lightweight;
  return (await import('../src/effect')).effectInterpreter;
}

// Deterministic local inventory. The same simulated transport runs in both profiles.
export function roomService(latencyMs = 120, holdMs = 30000) {
  let checks = 0;
  let holds = 0;
  return {
    counts: () => ({ checks, holds }),
    async load(args: readonly number[], signal: AbortSignal) {
      const [rooms, people] = args;
      if (
        args.length !== 2 ||
        !Number.isInteger(people) ||
        !Number.isInteger(rooms) ||
        rooms < 1 ||
        rooms > people ||
        people < 2 ||
        people > 10
      )
        throw Error('Invalid search');
      checks++;
      await lightweight.sleep(latencyMs, signal);
      return { rooms, people, available: rooms <= 4 && people <= rooms * 4 };
    },
    async run(quote: Quote, signal: AbortSignal) {
      if (!quote.available) throw Error('Unavailable');
      holds++;
      await lightweight.sleep(latencyMs, signal);
      return { quote, expiresAt: Date.now() + holdMs };
    },
  };
}
export function roomWorkflow(
  interpreter: Interpreter,
  onChange: (state: RoomState) => void,
  service = roomService()
) {
  return createWorkflow<Quote, Hold>({
    resource: 'availability',
    command: 'hold',
    load: service.load,
    run: service.run,
    canRun: (quote) => quote.available,
    expiresAt: (hold) => hold.expiresAt,
    interpreter,
    onChange,
  });
}
