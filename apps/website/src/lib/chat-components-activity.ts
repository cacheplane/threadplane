export const activityComponents = {
  'chat-tool-calls': {
    label: 'Display tool calls',
    options: [
      ['grouped', 'Grouped'],
      ['separate', 'Separate'],
    ],
  },
  'chat-subagent-card': {
    label: 'Specialist status',
    options: [
      ['running', 'Running'],
      ['complete', 'Complete'],
      ['error', 'Failed'],
    ],
  },
  'chat-reasoning': {
    label: 'Reasoning disclosure',
    options: [
      ['thinking', 'Thinking'],
      ['answered', 'Answered'],
      ['steps', 'Two steps'],
    ],
  },
  'chat-tool-call-card': {
    label: 'Weather lookup',
    options: [
      ['running', 'Running'],
      ['complete', 'Complete'],
      ['error', 'Failed'],
    ],
  },
  'chat-tool-call-template': {
    label: 'Match tool names',
    options: [
      ['named', 'Named'],
      ['wildcard', 'Wildcard'],
    ],
  },
  'chat-activity-template': {
    label: 'Message activity',
    options: [
      ['summary', 'Summary'],
      ['steps', 'Steps'],
    ],
  },
  'chat-run-activity-template': {
    label: 'Run progress',
    options: [
      ['waiting', 'Waiting'],
      ['reply', 'First reply'],
    ],
  },
} as const;
