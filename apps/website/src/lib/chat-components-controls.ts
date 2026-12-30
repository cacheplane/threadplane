export const controlsComponents = {
  'chat-input': {
    label: 'What Enter does',
    options: [
      ['send', 'Send'],
      ['newline', 'New line'],
    ],
  },
  'chat-select': {
    label: 'Choose a composer control',
    options: [
      ['model', 'Model'],
      ['pace', 'Trip pace'],
    ],
  },
  'chat-message-list': {
    label: 'How to render the answer',
    options: [
      ['markdown', 'Markdown'],
      ['text', 'Plain text'],
    ],
  },
  'chat-error': {
    label: 'Recovery action',
    options: [
      ['retry', 'Retry'],
      ['check', 'Check status'],
      ['none', 'No action'],
    ],
  },
  'chat-message': {
    label: 'Assistant message',
    options: [
      ['streaming', 'Streaming'],
      ['actions', 'With actions'],
    ],
  },
  'scroll-bubble': {
    label: 'Jump to the latest reply',
    options: [
      ['streaming', 'Streaming'],
      ['idle', 'Idle'],
    ],
  },
  'typing-indicator': {
    label: 'Waiting for the first word',
    options: [
      ['waiting', 'Waiting'],
      ['answer', 'First word'],
    ],
  },
} as const;
