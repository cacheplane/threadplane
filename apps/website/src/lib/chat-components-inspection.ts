export const inspectionComponents = {
  'chat-interrupt-panel': {
    label: 'Booking request',
    options: [
      ['summary', 'Summary'],
      ['details', 'Details'],
    ],
  },
  'chat-interrupt-template': {
    label: 'Pending decisions',
    options: [
      ['one', 'One request'],
      ['two', 'Two requests'],
    ],
  },
  'chat-trace': {
    label: 'Route lookup',
    options: [
      ['done', 'Done'],
      ['running', 'Running'],
      ['error', 'Failed'],
    ],
  },
  'chat-debug': {
    label: 'Trip inspector',
    options: [
      ['history', 'Checkpoints'],
      ['state', 'State only'],
    ],
  },
} as const;
