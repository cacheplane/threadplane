/** Framework-neutral chrome. Each app owns its live content and actions. */
export interface ExampleInfo {
  panel?: string;
  hint?: string;
  notice?: string;
}

const examples = {
  'ag-ui/a2ui': { hint: 'Request a flight form and edit your route.', notice: 'Demo only. No booking or payment.' },
  'ag-ui/client-tools': { hint: 'Ask for simulated weather, then try cancelling a status check.', notice: 'Fictional data. Booking decisions stay in the demo.' },
  'ag-ui/interrupts': { hint: 'Review a refund and change the amount before approving it.', notice: 'Simulation only. No payment is issued.' },
  'ag-ui/json-render': { hint: 'Ask for the airline dashboard and filter by disruption.', notice: 'Uses fixed data.' },
  'ag-ui/streaming': { hint: 'Send a short question and watch the reply appear.' },
  'ag-ui/subagents': { hint: 'Ask the specialists to plan a trip together.', notice: 'Fictional trip.' },
  'ag-ui/tool-views': { hint: 'Ask for the weather in Seattle to see a weather card.', notice: 'Simulated weather.' },
  'chat/a2ui': { hint: 'Request a flight form and choose a demo flight.', notice: 'Demo only. No booking or payment.' },
  'chat/debug': { hint: 'Ask “What is a jet bridge?” and inspect the saved steps.' },
  'chat/generative-ui': { hint: 'Ask for a dashboard, then request an update.', notice: 'Uses sample airline data.' },
  'chat/input': { panel: 'Composer', hint: 'Draft a message and see the input change.' },
  'chat/interrupts': { panel: 'Status', hint: 'Review a booking, then confirm or cancel it.', notice: 'Simulation only. No ticket is purchased.' },
  'chat/messages': { hint: 'Send a question and inspect the message components.' },
  'chat/subagents': { panel: 'Pipeline', hint: 'Ask the specialists to research a trip.', notice: 'Planning suggestions only. No live availability.' },
  'chat/theming': { panel: 'Theme', hint: 'Change the palette while keeping your draft.' },
  'chat/threads': { panel: 'Threads', hint: 'Start a conversation, then organize it from the row menu.' },
  'chat/timeline': { panel: 'Timeline', hint: 'Preview a checkpoint before creating a fork.', notice: 'Send continues the current chat. Fork creates a separate branch.' },
  'chat/tool-calls': { panel: 'Tool calls', hint: 'Ask about an airport and inspect the arguments and result.', notice: 'Read-only demo data.' },
  'deep-agents/filesystem': { panel: 'Files', hint: 'Draft a runway note and review the proposed file changes.', notice: 'Review changes before writing files.' },
  'deep-agents/memory': { panel: 'Memory', hint: 'Teach the agent a preference, then start a new chat.', notice: 'Stopping local delivery may leave backend work running.' },
  'deep-agents/planning': { panel: 'Plan', hint: 'Build a dispatch brief and follow the plan as it changes.', notice: 'Fixed aviation data.' },
  'deep-agents/skills': { panel: 'Skills', hint: 'Explore what the agent loads when it uses a skill.', notice: 'Sample data. Stopping delivery may leave backend work running.' },
  'deep-agents/subagents': { panel: 'Specialists', hint: 'Compare the research and weather specialists’ progress.', notice: 'Sample aviation data.' },
  'langgraph/client-tools': { hint: 'Compare a weather panel with a one-time snapshot.', notice: 'Simulated data. No real booking.' },
  'langgraph/decisions': { panel: 'Offered', hint: 'Ask about weather, a flight or an airport and see which components are offered.', notice: 'Sample aviation data.' },
  'langgraph/deployment-runtime': { hint: 'Send a message to the connected runtime.' },
  'langgraph/durable-execution': { panel: 'Pipeline', hint: 'Follow a request through Analyze, Plan and Generate.' },
  'langgraph/interrupts': { hint: 'Review a refund and try editing it before approval.', notice: 'Simulation only. No real charge.' },
  'langgraph/memory': { panel: 'Facts', hint: 'Share a fictional fact and ask the assistant to recall it.' },
  'langgraph/persistence': { panel: 'Threads', hint: 'Create two conversations and switch between them.' },
  'langgraph/streaming': { hint: 'Ask a question and watch the response arrive word by word.' },
  'langgraph/subgraphs': { panel: 'Route', hint: 'Compare the path taken by a greeting and a factual question.' },
  'langgraph/time-travel': { panel: 'Timeline', hint: 'Select a saved step and fork it with a new message.', notice: 'Send continues the conversation shown. Fork starts a new branch.' },
  'render/computed-functions': { panel: 'JSON', hint: 'Compare the input and output of a computation.' },
  'render/intelligent-ui': { hint: 'Change Copies before the quote finishes streaming.' },
  'render/element-rendering': { panel: 'JSON', hint: 'Toggle the conditional detail in a nested view.' },
  'render/registry': { panel: 'JSON', hint: 'Compare the registered badge with its fallback.' },
  'render/repeat-loops': { panel: 'JSON', hint: 'Reorder an item and follow its identity in the output.' },
  'render/spec-rendering': { panel: 'JSON', hint: 'Play the sample to see JSON become a view.' },
  'render/state-management': { panel: 'JSON', hint: 'Edit a value and see the rendered view update.' },
  'runtimes/aws-strands': { panel: 'Schedule', hint: 'Review the proposed meeting before deciding.', notice: 'Simulation only. No meeting is booked.' },
  'runtimes/mastra': { panel: 'Packing list', hint: 'Review a campsite reservation and inspect the packing list.', notice: 'Simulation only. No reservation is made.' },
  'runtimes/microsoft-agent-framework': { panel: 'Expense', hint: 'Review an expense draft before deciding.', notice: 'Simulation only. No expense is submitted.' },
} satisfies Record<string, ExampleInfo>;

export type ExampleKey = keyof typeof examples;

export function exampleInfo(key?: ExampleKey): ExampleInfo {
  return key ? examples[key] : {};
}
