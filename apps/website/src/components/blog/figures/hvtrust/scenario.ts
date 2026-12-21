/**
 * Every value the HVTrust post's figures show. `scenario.spec.ts` checks the
 * weights and formula against the hardening design we wrote from HVTracker's
 * published scoring code (docs/superpowers/specs/2026-06-18-hvtrust-supply-chain-hardening-design.md),
 * the June 24 readings against the campaign record, each file against the
 * repo, and the post's numbers against these.
 */

/** A signal HVTracker read on June 24, and the dimensions it feeds. */
export type SignalId =
  | 'scorecard'
  | 'provenance'
  | 'listed'
  | 'license'
  | 'signed';
export type DimensionId = 'safety' | 'identity' | 'transparency';

/** One signal's share of one dimension, as HVTracker weights it. */
interface Part {
  signal: SignalId;
  /** The signal's coefficient inside the dimension's formula. */
  coefficient: number;
  /** The reading on June 24, from 0 to 1. */
  reading: number;
  /** coefficient × reading × the dimension's weight, to one decimal. */
  points: string;
}

const dimensions: readonly {
  id: DimensionId;
  name: string;
  weight: number;
  formula: string;
  points: string;
  /** points of weight, as one literal. */
  score: string;
  parts: readonly Part[];
}[] = [
  {
    id: 'safety',
    name: 'Safety / Integrity',
    weight: 25,
    formula:
      '0.5·OSSF-Scorecard + 0.3·has_provenance + 0.2·signed_commits_ratio',
    points: '21.2',
    score: '21.2 of 25',
    parts: [
      { signal: 'scorecard', coefficient: 0.5, reading: 0.77, points: '9.6' },
      { signal: 'provenance', coefficient: 0.3, reading: 1, points: '7.5' },
      { signal: 'signed', coefficient: 0.2, reading: 0.82, points: '4.1' },
    ],
  },
  {
    id: 'identity',
    name: 'Identity / Provenance',
    weight: 18,
    formula: '0.6·listed_in_registry + 0.4·has_provenance',
    points: '18.0',
    score: '18.0 of 18',
    parts: [
      { signal: 'listed', coefficient: 0.6, reading: 1, points: '10.8' },
      { signal: 'provenance', coefficient: 0.4, reading: 1, points: '7.2' },
    ],
  },
  {
    id: 'transparency',
    name: 'Transparency',
    weight: 17,
    formula: '0.5·license_present + 0.5·OSSF-Scorecard',
    points: '15.0',
    score: '15.0 of 17',
    parts: [
      { signal: 'license', coefficient: 0.5, reading: 1, points: '8.5' },
      { signal: 'scorecard', coefficient: 0.5, reading: 0.77, points: '6.5' },
    ],
  },
];

export const hvtrustScenario = {
  measuredOn: '2026-06-24',
  score: '82.8',
  grade: 'A',
  gradeBands: { A: 80, B: 65, C: 50 },
  /** The readings on June 24, as the post states them. */
  readings: {
    scorecard: '7.7',
    signedCommits: '82%',
    stars: 99,
  },
  dimensions,
  /** The two dimensions these signals don't feed. */
  rest: [
    {
      name: 'Maintenance',
      weight: 20,
      score: 'Up to 20',
      inputs: 'Commit freshness and weekly commits',
    },
    {
      name: 'Adoption',
      weight: 20,
      score: 'Up to 20',
      inputs: 'Stars and downloads',
    },
  ],
  /** The three dimensions' points out of their 60, every signal present. */
  evidencePoints: '54.3',
  evidenceWeight: 60,
  evidenceTotal: '54.3 of 60',
  signals: [
    {
      id: 'scorecard',
      label: 'OpenSSF Scorecard',
      reading: '7.7 of 10',
      points: '16.2',
      summary: 'OpenSSF Scorecard: 16.2 points, from Safety and Transparency.',
    },
    {
      id: 'provenance',
      label: 'npm provenance',
      reading: 'Every package',
      points: '14.7',
      summary: 'npm provenance: 14.7 points, from Safety and Identity.',
    },
    {
      id: 'listed',
      label: 'Listed on HVTracker',
      reading: 'Yes',
      points: '10.8',
      summary: 'Listed on HVTracker: 10.8 points, from Identity.',
    },
    {
      id: 'license',
      label: 'MIT license',
      reading: 'Declared',
      points: '8.5',
      summary: 'MIT license: 8.5 points, from Transparency.',
    },
    {
      id: 'signed',
      label: 'Signed commits',
      reading: '82% of recent commits',
      points: '4.1',
      summary: 'Signed commits: 4.1 points, from Safety.',
    },
  ] satisfies readonly {
    id: SignalId;
    label: string;
    reading: string;
    points: string;
    summary: string;
  }[],
  /** Figure 2: where each signal comes from in this repo, and how to check it. */
  sources: [
    {
      signal: 'OpenSSF Scorecard',
      file: '.github/workflows/scorecard.yml',
      evidence: 'publish_results: true',
      what: 'Runs the Scorecard every Tuesday and on every push to main, then publishes the result.',
      check: 'Open the Scorecard viewer for cacheplane/threadplane.',
      href: 'https://scorecard.dev/viewer/?uri=github.com/cacheplane/threadplane',
    },
    {
      signal: 'npm provenance',
      file: '.github/workflows/publish.yml',
      evidence: "NPM_CONFIG_PROVENANCE: 'true'",
      what: 'Publishes from GitHub Actions through npm trusted publishing, so no npm token exists to leak.',
      check: 'Run npm audit signatures in your app after you install.',
      href: 'https://docs.npmjs.com/generating-provenance-statements',
    },
    {
      signal: 'Release provenance',
      file: '.github/workflows/release-provenance.yml',
      evidence: 'generator_generic_slsa3.yml',
      what: 'Attaches each package tarball and a signed SLSA provenance file to the GitHub release.',
      check: 'Download them from any release and run slsa-verifier.',
      href: 'https://github.com/cacheplane/threadplane/releases',
    },
    {
      signal: 'Signed commits',
      file: 'CONTRIBUTING.md',
      evidence: '`main` requires signed commits.',
      what: 'Branch protection rejects an unsigned commit on main.',
      check: 'Look for Verified beside each commit on GitHub.',
      href: 'https://github.com/cacheplane/threadplane/commits/main',
    },
    {
      signal: 'Security policy',
      file: 'SECURITY.md',
      evidence: 'private vulnerability reporting',
      what: 'Reports go to a private advisory, and we aim to acknowledge them within five business days.',
      check: 'Read the policy before you report anything.',
      href: 'https://github.com/cacheplane/threadplane/security/policy',
    },
    {
      signal: 'MIT license',
      file: 'LICENSE',
      evidence: 'MIT License',
      what: 'The repository declared MIT in June. Since August 30, every published package is MIT too.',
      check: 'Read the license field in each package.json.',
      href: 'https://github.com/cacheplane/threadplane/blob/main/LICENSE',
    },
  ],
} as const;
