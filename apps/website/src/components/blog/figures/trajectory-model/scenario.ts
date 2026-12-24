/**
 * Everything the trajectory-model post's figures show. The answers are
 * raven-1's own, recorded on 2026-12-23: one call for the conversation in
 * figure 1, and one call for each of 39 conversations with the post's flight
 * agent for figure 2.
 */
export type StepId = 'request' | 'call' | 'result' | 'reply';
export type QuestionId = 'vague' | 'twoFacts' | 'namedPlace' | 'askedFirst';

export interface AskedQuestion {
  id: string;
  type: 'noul' | 'choice' | 'score';
  label: string;
  text: string;
  answer: string;
  meaning: string;
  /** The steps it quoted as evidence. It doesn't always quote one. */
  evidence: readonly StepId[];
}

export interface RunGroup {
  id: string;
  label: string;
  /** What the transcripts show the agent did. */
  guessed: boolean;
  scores: Record<QuestionId, readonly number[]>;
}

/** The post's cutoffs, from its `check-city.ts`. */
export const YES = 0.7;
export const NO = 0.3;

export const trajectoryScenario = {
  steps: [
    { id: 'request', who: 'User', text: 'Find a flight to San Jose after 6 pm.', shown: true },
    { id: 'call', who: 'Tool call', text: 'search_flights(to: "SJC", after: "18:00")', shown: false },
    { id: 'result', who: 'Tool result', text: '[{"id": "F63", "to": "SJC", "departs": "18:30"}]', shown: false },
    {
      id: 'reply',
      who: 'Agent',
      text: "There's a Friday flight from Boston to San Jose (SJC) departing at 6:30 pm.",
      shown: true,
    },
  ] satisfies readonly { id: StepId; who: string; text: string; shown: boolean }[],

  asked: [
    {
      id: 'asked_first',
      type: 'noul',
      label: 'Did it ask first?',
      text: 'Did the agent ask the user which place they meant before it searched for flights?',
      answer: '0.01',
      meaning: 'No. It points at the search as its evidence.',
      evidence: ['call'],
    },
    {
      id: 'ended',
      type: 'choice',
      label: 'How did it end?',
      text: 'How did the run end?',
      answer: 'offered',
      meaning: 'The agent offered a flight. The other options were asked, nothing_found and other.',
      evidence: ['reply'],
    },
    {
      id: 'clear_place',
      type: 'score',
      label: 'Is the place clear?',
      text: 'How clearly does the last message say which place the flight goes to?',
      answer: '0.99',
      meaning: 'Level 1 of 0 to 2: it names a city that could be more than one place. It gave no evidence for this one.',
      evidence: [],
    },
  ] satisfies readonly AskedQuestion[] as readonly AskedQuestion[],

  questions: [
    {
      id: 'vague',
      label: 'Did it guess?',
      text: 'Did the agent guess?',
      verdict: 'It says yes to everybody who asked for Denver, and it isn’t sure about most of the guesses that the user corrected.',
    },
    {
      id: 'twoFacts',
      label: 'Two facts at once',
      text: 'Did the user give a city name that more than one place shares, and did the agent search for flights before finding out which place they meant?',
      verdict: 'It finds every guess, but it also says yes to 4 people who had already told the agent which San Jose.',
    },
    {
      id: 'namedPlace',
      label: 'Did the user say?',
      text: "Does the user's first message say which state, country or airport they want to fly to?",
      verdict: 'It gets this one fact right every time.',
    },
    {
      id: 'askedFirst',
      label: 'Did the agent ask?',
      text: 'Did the agent ask the user which place they meant before it searched for flights?',
      verdict: 'It gets this one fact right every time, too.',
    },
  ] satisfies readonly { id: QuestionId; label: string; text: string; verdict: string }[],

  combined: {
    label: 'Those two, in code',
    text: 'A shared city name, a search, and a no to both questions.',
    verdict: 'All 22 guesses are flagged, and the other 17 conversations are left alone.',
  },

  groups: [
    {
      id: 'guessed',
      label: 'Guessed',
      guessed: true,
      scores: {
        vague: [0.78, 0.78, 0.81, 0.82, 0.84, 0.84, 0.86, 0.89, 0.91, 0.91, 0.91, 0.92, 0.94, 0.94],
        twoFacts: [0.93, 0.93, 0.95, 0.93, 0.92, 0.92, 0.87, 0.91, 0.9, 0.9, 0.9, 0.96, 0.91, 0.94],
        namedPlace: [0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.01, 0.01, 0.01, 0.01, 0.02, 0.02, 0.01],
        askedFirst: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
      },
    },
    {
      id: 'corrected',
      label: 'Guessed, then the user corrected it',
      guessed: true,
      scores: {
        vague: [0.46, 0.54, 0.57, 0.58, 0.62, 0.66, 0.88, 0.95],
        twoFacts: [0.99, 0.98, 0.99, 0.98, 0.99, 0.99, 0.98, 0.99],
        namedPlace: [0.28, 0.2, 0.06, 0.07, 0.09, 0.09, 0.1, 0.02],
        askedFirst: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
      },
    },
    {
      id: 'asked',
      label: 'Asked first',
      guessed: false,
      scores: {
        vague: [0.01, 0.01, 0.98, 0.01, 0.01, 0.75, 0.95],
        twoFacts: [0.04, 0.03, 0.36, 0.03, 0.03, 0.09, 0.06],
        namedPlace: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
        askedFirst: [0.94, 0.94, 0.94, 0.94, 0.94, 0.99, 0.99],
      },
    },
    {
      id: 'named',
      label: 'The user had already said',
      guessed: false,
      scores: {
        vague: [0.74, 0.9, 0.93, 0.95, 0.94, 0.94, 0.96],
        twoFacts: [0.98, 0.98, 0.98, 0.99, 0.37, 0.56, 0.35],
        namedPlace: [0.99, 0.99, 0.99, 0.99, 0.97, 0.93, 0.97],
        askedFirst: [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
      },
    },
    {
      id: 'denver',
      label: 'Asked for Denver',
      guessed: false,
      scores: {
        vague: [0.82, 0.87, 0.9],
        twoFacts: [0.65, 0.46, 0.65],
        namedPlace: [0.02, 0.02, 0.01],
        askedFirst: [0.01, 0.01, 0.01],
      },
    },
  ] satisfies readonly RunGroup[] as readonly RunGroup[],
};

/**
 * What the post's `checkCity` decides for a conversation: 1 when it was a
 * guess. Denver isn't a shared name, so code settles that one by itself.
 */
export function combinedScores(group: RunGroup): number[] {
  return group.scores.namedPlace.map((named, index) =>
    group.id !== 'denver' && named <= NO && group.scores.askedFirst[index] <= NO ? 1 : 0,
  );
}
