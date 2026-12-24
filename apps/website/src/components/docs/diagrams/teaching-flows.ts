import type { NetworkDefinition } from './diagram-model';

// Angular AG-UI tool-views guide and the chat tool-views component/registry bridge.
export const toolViewFlow: NetworkDefinition = {
  kind: 'flow',
  title: 'The server runs the tool. Your app owns the view.',
  caption:
    'Tool arguments and results cross the boundary as data. The frontend matches the tool name to a registered component; no UI spec comes from the server.',
  description:
    'The server executes the tool and streams its arguments and result. The AG-UI session reduces those events into a tool call associated with its assistant message. In the browser, the views registry matches the tool name to a component. The render bridge supplies inputs from arguments and the parsed result. TOOL_CALL_END means the arguments ended, not that the result arrived; the view must check the data it needs before leaving its loading state. This is presentation of a server tool, not browser execution of a client tool.',
  width: 580,
  height: 528,
  groups: [
    { label: 'Server · tool execution', x: 12, y: 12, width: 556, height: 144 },
    { label: 'Browser · presentation', x: 12, y: 208, width: 556, height: 308 },
  ],
  nodes: [
    {
      id: 'tool',
      x: 150,
      y: 56,
      width: 280,
      title: 'Server tool',
      detail: 'Executes and returns plain data',
    },
    {
      id: 'adapter',
      x: 150,
      y: 240,
      width: 280,
      title: 'AG-UI session',
      detail: 'Tool call, arguments and result',
      accent: true,
    },
    {
      id: 'view',
      x: 150,
      y: 424,
      width: 280,
      title: 'Registered component',
      detail: 'Inputs from arguments and result',
    },
  ],
  edges: [
    {
      from: 'tool',
      to: 'adapter',
      points: [
        [290, 132],
        [290, 240],
      ],
      dashed: true,
      label: { text: 'protocol events', x: 420, y: 192 },
    },
    {
      from: 'adapter',
      to: 'view',
      points: [
        [290, 316],
        [290, 424],
      ],
      label: { text: 'match the tool name', x: 420, y: 376 },
    },
  ],
};

// Render Events guide and libs/angular/render/src/lib/render-element.component.ts dispatch/follow-up handling.
export const renderEventFlow: NetworkDefinition = {
  kind: 'flow',
  title: 'An event becomes an application action',
  caption:
    'The spec names an action; your application supplies the handler. A handler may update state, navigate, or do other work. The dashed path applies when it writes to bound state.',
  description:
    'A rendered component calls emit(event). The element’s on[event] binding selects an action name. The dispatcher resolves parameters and calls the registered handler, subject to any confirmation. The handler may update the signal state store; bound component props then react to the new values. State writes are optional: handlers can instead log, navigate, or perform asynchronous work. Success and error follow-ups remain configured by the action binding. This is a client-side action flow, not a network request by itself.',
  width: 580,
  height: 650,
  nodes: [
    {
      id: 'component',
      x: 150,
      y: 32,
      width: 280,
      title: 'Rendered component',
      detail: 'Calls emit(event)',
    },
    {
      id: 'binding',
      x: 150,
      y: 202,
      width: 280,
      title: 'Action binding',
      detail: 'on[event] selects an action',
      accent: true,
    },
    {
      id: 'handler',
      x: 150,
      y: 372,
      width: 280,
      title: 'Registered handler',
      detail: 'Application-owned behavior',
    },
    {
      id: 'store',
      x: 150,
      y: 542,
      width: 280,
      title: 'Signal state store',
      detail: 'Values used by bound props',
    },
  ],
  edges: [
    {
      from: 'component',
      to: 'binding',
      points: [
        [290, 108],
        [290, 202],
      ],
      label: { text: 'look up the event', x: 420, y: 162 },
    },
    {
      from: 'binding',
      to: 'handler',
      points: [
        [290, 278],
        [290, 372],
      ],
      label: { text: 'resolve params · dispatch', x: 430, y: 332 },
    },
    {
      from: 'handler',
      to: 'store',
      points: [
        [290, 448],
        [290, 542],
      ],
      label: { text: 'optional state write', x: 420, y: 502 },
    },
    {
      from: 'store',
      to: 'component',
      points: [
        [150, 580],
        [32, 580],
        [32, 70],
        [150, 70],
      ],
      dashed: true,
      label: { text: 'bound values', x: 90, y: 350 },
    },
  ],
};

// LangGraph state-management guide: a thread identifies persisted checkpoint history.
export const checkpointHistory: NetworkDefinition = {
  kind: 'architecture',
  title: 'One thread. A history of saved states.',
  caption:
    'The thread ID identifies the conversation. Checkpoints preserve earlier states; the browser does not become the checkpoint store.',
  description:
    'A thread on the server owns a history of immutable checkpoint snapshots. Earlier and later checkpoints contain the state saved at different points in execution. The branches show ownership, not parallel execution. A checkpoint ID identifies a particular saved state within that thread. The application uses a thread ID to retrieve persisted history; retaining the ID in the browser does not persist the conversation itself.',
  width: 580,
  height: 350,
  groups: [
    {
      label: 'Server · persisted history',
      x: 4,
      y: 4,
      width: 572,
      height: 338,
    },
  ],
  nodes: [
    {
      id: 'thread',
      x: 180,
      y: 48,
      width: 220,
      title: 'Thread',
      detail: 'One conversation ID',
      accent: true,
    },
    {
      id: 'first',
      x: 15,
      y: 234,
      width: 170,
      title: 'Checkpoint 1',
      detail: 'Earlier state',
    },
    {
      id: 'second',
      x: 205,
      y: 234,
      width: 170,
      title: 'Checkpoint 2',
      detail: 'Later state',
    },
    {
      id: 'latest',
      x: 395,
      y: 234,
      width: 170,
      title: 'Checkpoint 3',
      detail: 'Latest saved state',
    },
  ],
  edges: [
    {
      from: 'thread',
      to: 'first',
      points: [
        [290, 124],
        [290, 190],
        [100, 190],
        [100, 234],
      ],
      label: { text: 'checkpoint history', x: 410, y: 174 },
    },
    {
      from: 'thread',
      to: 'second',
      points: [
        [290, 124],
        [290, 234],
      ],
    },
    {
      from: 'thread',
      to: 'latest',
      points: [
        [290, 124],
        [290, 190],
        [480, 190],
        [480, 234],
      ],
    },
  ],
};

// Live Evaluation guides (Angular and React) and the check() policy in examples/chat/evals/genui.eval.spec.ts.
export const liveEvaluationFlow: NetworkDefinition = {
  kind: 'flow',
  title: 'A real run, checked two ways',
  caption:
    'The exact checks run on your machine and always assert. The judge is a hosted model, so the test asserts on its answer only when the judge is sure.',
  description:
    'A test creates a headless session and submits a prompt to the real agent, which runs the model and prompt you ship. The streamed run comes back as the session snapshot: its messages and tool calls. The snapshot is then checked two ways. Exact checks run offline: they parse the surface, check every component against the catalog and count fields, and they always assert. The trajectory judge is a hosted model that receives the last turn with typed questions and answers each one with a probability. The test asserts on an answer only when the judge is sure, and reports the rest. An exact check or a sure answer fails the test. Neither path renders the surface, so neither one sees pixels.',
  width: 580,
  height: 740,
  nodes: [
    {
      id: 'test',
      x: 150,
      y: 24,
      width: 280,
      title: 'Your test',
      detail: 'A headless session in Vitest',
    },
    {
      id: 'agent',
      x: 150,
      y: 172,
      width: 280,
      title: 'Real agent',
      detail: 'The model and prompt you ship',
      accent: true,
    },
    {
      id: 'snapshot',
      x: 150,
      y: 320,
      width: 280,
      title: 'Session snapshot',
      detail: 'Messages and tool calls',
    },
    {
      id: 'exact',
      x: 20,
      y: 468,
      width: 250,
      title: 'Exact checks',
      detail: 'Parses the surface, checks the catalog, counts fields',
    },
    {
      id: 'judge',
      x: 310,
      y: 468,
      width: 250,
      title: 'Trajectory judge',
      detail: 'Answers typed questions with a probability',
    },
    {
      id: 'result',
      x: 150,
      y: 628,
      width: 280,
      title: 'Test result',
      detail: 'An exact check or a sure answer fails the test',
    },
  ],
  edges: [
    {
      from: 'test',
      to: 'agent',
      points: [
        [290, 100],
        [290, 172],
      ],
      label: { text: 'submit a prompt', x: 400, y: 140 },
    },
    {
      from: 'agent',
      to: 'snapshot',
      points: [
        [290, 248],
        [290, 320],
      ],
      dashed: true,
      label: { text: 'streamed run', x: 400, y: 288 },
    },
    {
      from: 'snapshot',
      to: 'exact',
      points: [
        [220, 396],
        [220, 432],
        [145, 432],
        [145, 468],
      ],
      label: { text: 'offline', x: 80, y: 424 },
    },
    {
      from: 'snapshot',
      to: 'judge',
      points: [
        [360, 396],
        [360, 432],
        [435, 432],
        [435, 468],
      ],
      label: { text: 'last turn, hosted', x: 505, y: 424 },
    },
    {
      from: 'exact',
      to: 'result',
      points: [
        [145, 556],
        [145, 592],
        [220, 592],
        [220, 628],
      ],
      label: { text: 'always asserts', x: 78, y: 584 },
    },
    {
      from: 'judge',
      to: 'result',
      points: [
        [435, 556],
        [435, 592],
        [360, 592],
        [360, 628],
      ],
      dashed: true,
      label: { text: 'only when sure', x: 505, y: 584 },
    },
  ],
};
