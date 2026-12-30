export const incident = {
  root: 'incident',
  elements: {
    incident: {
      type: 'Card',
      props: {
        title: 'Checkout API',
      },
      children: ['status', 'detail'],
    },
    status: {
      type: 'Badge',
      props: {
        label: 'Investigating',
      },
    },
    detail: {
      type: 'Text',
      props: {
        content: 'p95 latency rose from 220 ms to 840 ms.',
      },
    },
  },
};

export const review = {
  root: 'review',
  elements: {
    review: {
      type: 'Card',
      props: {
        title: 'Keyboard shortcuts',
      },
      children: ['checks', 'status'],
    },
    checks: {
      type: 'Text',
      props: {
        content: 'PR #184 · 12 checks passed',
      },
    },
    status: {
      type: 'Badge',
      props: {
        label: 'Ready for review',
      },
    },
  },
};
