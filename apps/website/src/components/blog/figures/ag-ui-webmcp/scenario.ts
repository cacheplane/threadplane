/**
 * Every value the AG-UI vs WebMCP post's figure shows. `scenario.spec.ts`
 * checks the tool against the AG-UI client-tools example and its recorded
 * conversation, and parses every AG-UI payload with the protocol's own
 * schemas. No example in this repo runs WebMCP, so that side is a sketch that
 * reuses the same function, and the figure says so.
 */
const question = "What's the weather in San Francisco?";
const reply = "It's 68°F and sunny in San Francisco right now.";
const args = { location: 'San Francisco' };
const result = {
  location: 'San Francisco',
  temperatureF: 68,
  conditions: 'Sunny',
  humidity: 55,
  windMph: 8,
};
const description = 'Look up the current weather for a location.';
/** What `deriveJsonSchema()` makes of the example's `z.object({ location: z.string() })`. */
const inputSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  properties: { location: { type: 'string' } },
  required: ['location'],
  additionalProperties: false,
};

export interface Hop {
  readonly from: string;
  readonly to: string;
  readonly what: string;
  readonly code?: string;
  /** Words a person or a model says, shown as prose rather than code. */
  readonly says?: string;
}

export const doorsScenario = {
  tool: { name: 'get_weather', description, inputSchema, args, result },
  question,
  reply,
  agUi: {
    run: {
      threadId: 't1',
      runId: 'r1',
      state: {},
      messages: [{ id: 'm1', role: 'user', content: question }],
      tools: [{ name: 'get_weather', description, parameters: inputSchema }],
      context: [],
      forwardedProps: {},
    },
    events: [
      {
        type: 'TOOL_CALL_START',
        toolCallId: 'c1',
        toolCallName: 'get_weather',
      },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'c1', delta: JSON.stringify(args) },
      { type: 'TOOL_CALL_END', toolCallId: 'c1' },
    ],
    toolMessage: {
      id: 'm3',
      role: 'tool',
      toolCallId: 'c1',
      content: JSON.stringify(result),
    },
  },
} as const;

const { agUi } = doorsScenario;

export const doors = [
  {
    label: 'AG-UI: your assistant',
    sees: 'Your app sees the whole conversation: the question, the tool call, the result and the reply.',
    note: 'From the AG-UI client tools example.',
    hops: [
      {
        from: 'Your app',
        to: 'Your agent',
        what: 'Starts a run with the question and the tools the browser offers.',
        code: JSON.stringify(
          { messages: agUi.run.messages, tools: agUi.run.tools },
          null,
          2
        ),
      },
      {
        from: 'Your agent',
        to: 'Your app',
        what: 'Streams the call as events.',
        code: agUi.events.map((event) => JSON.stringify(event)).join('\n'),
      },
      {
        from: 'Your app',
        to: 'Your app',
        what: 'Runs get_weather in the page.',
        code: JSON.stringify(doorsScenario.tool.result, null, 2),
      },
      {
        from: 'Your app',
        to: 'Your agent',
        what: 'Sends the result as a tool message in the next run.',
        code: JSON.stringify(agUi.toolMessage, null, 2),
      },
      {
        from: 'Your agent',
        to: 'Your app',
        what: 'Streams the reply, and your chat renders it.',
        says: reply,
      },
    ] satisfies readonly Hop[],
  },
  {
    label: 'WebMCP: the browser’s agent',
    sees: 'Your app sees one call and its arguments. The question and the reply stay with the browser’s agent.',
    note: 'A sketch: no example in this repo runs WebMCP. It reuses the same function.',
    hops: [
      {
        from: 'Your page',
        to: 'The browser',
        what: 'Registers get_weather with its description, input schema and execute function.',
      },
      {
        from: 'The person',
        to: 'The browser’s agent',
        what: 'Asks their own agent, in its own interface.',
        says: question,
      },
      {
        from: 'The browser’s agent',
        to: 'Your page',
        what: 'Calls the tool. execute runs in the page, with the person’s session.',
        code: JSON.stringify(args, null, 2),
      },
      {
        from: 'Your page',
        to: 'The browser’s agent',
        what: 'Returns the result.',
        code: JSON.stringify(doorsScenario.tool.result, null, 2),
      },
      {
        from: 'The browser’s agent',
        to: 'The person',
        what: 'Answers in its own interface. Your app never sees the reply.',
      },
    ] satisfies readonly Hop[],
  },
] as const;
