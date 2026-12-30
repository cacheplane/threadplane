export const sessionGuides = {
  'error-handling': {
    label: 'Choose how to recover',
    options: [
      ['check', 'Check'],
      ['retry', 'Retry'],
      ['none', 'No action'],
    ],
  },
  'writing-an-adapter': {
    label: 'Choose what to inspect',
    options: [
      ['status', 'Session'],
      ['delivery', 'Delivery'],
    ],
  },
  lifecycle: {
    label: 'Choose a composer metric',
    options: [
      ['count', 'Sent count'],
      ['time', 'Last sent'],
    ],
  },
  'client-boundaries': {
    label: 'Choose where to mount the provider',
    options: [
      ['keep', 'Keep session'],
      ['dispose', 'Start over'],
    ],
  },
} as const;
