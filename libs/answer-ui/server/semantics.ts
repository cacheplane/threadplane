// Agents transmit keys only. The host owns the vocabulary of specialist groups
// and the short observation seen by the answer model.
export const semanticPolicy = {
  prefix: 'Inferred user needs (check against the latest request) — ',
  goals: {
    understand: 'understand how or why',
    compare: 'see the differences',
    explore: 'try alternatives',
    calculate: 'get a result',
    lookup: 'find a fact',
    debug: 'locate a problem',
    create: 'get a new artifact',
    revise: 'change existing material',
    decide: 'make a choice',
  },
  subjects: {
    code: ['execution'],
    'text-encoding': ['encoding'],
    motion: ['kinematics'],
    data: ['records'],
    language: ['revision'],
    images: ['revision', 'color'],
    quantities: ['quantities'],
    time: ['quantities'],
    color: ['color'],
    space: ['geometry'],
    navigation: ['geometry', 'direction'],
    general: [],
  },
  interaction: {
    adjust: 'change inputs and see the effect',
    step: 'advance through stages',
    choose: 'switch between options',
    inspect: 'inspect individual parts',
    read: 'read without interacting',
    unspecified: '',
  },
  constraints: {
    brief: 'brief',
    exact: 'exact output',
    copyable: 'ready to copy',
    'no-commentary': 'no surrounding commentary',
  },
} as const;

// Replace the observation prefix only. Keep v2 catalogs usable and never
// interpolate a message ID, value or proposal text into the instructions.
export const followUpIntent = {
  explain: 'Inferred (verify) — explain',
  inspect: 'Inferred (verify) — inspect',
  modify: 'Inferred (verify) — modify',
  replace: 'Inferred (verify) — replace',
  previous: ' the prior example, ',
  changed: ' the edited example, ',
} as const;
