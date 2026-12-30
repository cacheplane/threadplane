export const richGuides = {
  'generative-ui': {
    label: 'Choose a message format',
    options: [
      ['render', 'json-render'],
      ['a2ui', 'A2UI'],
      ['answer', 'Answer UI'],
    ],
  },
  'client-tools': {
    label: 'Choose who supplies the result',
    options: [
      ['function', 'Browser'],
      ['ask', 'Traveler'],
    ],
  },
  'custom-catalogs': {
    label: 'Choose an A2UI catalog',
    options: [
      ['custom', 'Custom'],
      ['basic', 'Basic'],
    ],
  },
} as const;
