// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, missingPages, only, today } from '../release-0-1-0/tagged-source';
import { hvtrustScenario as s } from './scenario';

/** The design we wrote from HVTracker's scoring code before the grade. */
const design = today(
  'docs/superpowers/specs/2026-06-18-hvtrust-supply-chain-hardening-design.md'
);
/** The announcement's record of what HVTracker read on June 24. */
const campaign = today(
  'docs/superpowers/specs/gtm/2026-06-24-grade-a-trust-campaign-design.md'
);
const xDraft = today('marketing/cowork/inbox/2026-06-24-grade-a-x.json');
const post = today(
  'apps/website/content/blog/2026-06-24-threadplane-earns-grade-a-hvtrust.mdx'
)
  .split('\n---\n')
  .slice(1)
  .join('\n---\n');

const round = (value: number) => (Math.round(value * 10) / 10).toFixed(1);
const signal = (id: string) =>
  only(s.signals, (item) => item.id === id, `signal ${id}`);

describe('HVTrust figures, against the scoring formula', () => {
  it('uses the weights and formulas the design recorded', () => {
    for (const dimension of s.dimensions) {
      expect(design).toContain(
        `| ${dimension.name} | ${dimension.weight} | \`${dimension.formula}\` |`
      );
    }
    for (const dimension of s.rest)
      expect(design).toMatch(
        new RegExp(`\\| ${dimension.name} \\| ${dimension.weight} \\|`)
      );
    const weights = [...s.dimensions, ...s.rest].map((d) => d.weight);
    expect(weights.reduce((a, b) => a + b, 0)).toBe(100);
    expect(design).toContain('A ≥80, B ≥65, C ≥50');
    expect(s.gradeBands).toEqual({ A: 80, B: 65, C: 50 });
  });

  it("takes each part's coefficient from its dimension's formula", () => {
    const term: Record<string, string> = {
      scorecard: 'OSSF-Scorecard',
      provenance: 'has_provenance',
      signed: 'signed_commits_ratio',
      listed: 'listed_in_registry',
      license: 'license_present',
    };
    for (const dimension of s.dimensions) {
      for (const part of dimension.parts) {
        expect(dimension.formula).toContain(
          `${part.coefficient}·${term[part.signal]}`
        );
      }
      const coefficients = dimension.parts
        .map((part) => part.coefficient)
        .reduce((a, b) => a + b, 0);
      expect(coefficients).toBeCloseTo(1);
    }
  });

  it('computes every number it shows', () => {
    let evidence = 0;
    const bySignal: Record<string, number> = {};
    for (const dimension of s.dimensions) {
      let sum = 0;
      for (const part of dimension.parts) {
        const points = part.coefficient * part.reading * dimension.weight;
        expect(part.points, `${dimension.id} ${part.signal}`).toBe(
          round(points)
        );
        sum += points;
        bySignal[part.signal] = (bySignal[part.signal] ?? 0) + points;
      }
      expect(dimension.points).toBe(round(sum));
      expect(dimension.score).toBe(
        `${dimension.points} of ${dimension.weight}`
      );
      evidence += sum;
    }
    expect(s.evidencePoints).toBe(round(evidence));
    expect(s.evidenceWeight).toBe(
      s.dimensions.reduce((a, d) => a + d.weight, 0)
    );
    expect(s.evidenceTotal).toBe(`${s.evidencePoints} of ${s.evidenceWeight}`);
    for (const item of s.signals)
      expect(item.points, item.id).toBe(round(bySignal[item.id]));
  });

  it('spells each summary as a whole literal that agrees with its parts', () => {
    for (const item of s.signals) {
      const names = s.dimensions
        .filter((d) => d.parts.some((part) => part.signal === item.id))
        .map((d) => d.name.split(' / ')[0]);
      expect(item.summary).toBe(
        `${item.label}: ${item.points} points, from ${names.join(' and ')}.`
      );
    }
  });
});

describe('HVTrust figures, against the June 24 readings', () => {
  it('reads what the announcement recorded', () => {
    expect(xDraft).toContain(`${s.score}/100`);
    expect(xDraft).toContain(`OSSF Scorecard ${s.readings.scorecard}/10`);
    expect(xDraft).toContain(
      `${s.readings.signedCommits} of recent commits signed`
    );
    expect(xDraft).toContain('verifiable npm provenance');
    expect(xDraft).toContain('MIT license');
    expect(campaign).toContain(`| GitHub stars | ${s.readings.stars} |`);
    expect(Number(s.score)).toBeGreaterThanOrEqual(s.gradeBands.A);
  });

  it('feeds the formula those readings', () => {
    const reading = (id: string) =>
      only(
        s.dimensions.flatMap((d) => d.parts),
        (part) => part.signal === id,
        `part ${id}`
      ).reading;
    expect(reading('scorecard')).toBe(Number(s.readings.scorecard) / 10);
    expect(reading('signed')).toBe(
      Number.parseInt(s.readings.signedCommits, 10) / 100
    );
    expect(reading('provenance')).toBe(1);
    expect(reading('license')).toBe(1);
    expect(reading('listed')).toBe(1);
    expect(signal('scorecard').reading).toBe(`${s.readings.scorecard} of 10`);
    expect(signal('signed').reading).toBe(
      `${s.readings.signedCommits} of recent commits`
    );
  });
});

describe('HVTrust figures, against the repository today', () => {
  it('finds every signal in the file Figure 2 names', () => {
    for (const source of s.sources)
      expect(today(source.file), source.file).toContain(source.evidence);
  });

  it('describes each file truthfully', () => {
    const scorecard = today('.github/workflows/scorecard.yml');
    expect(scorecard).toMatch(/cron: '\d+ \d+ \* \* 2'/);
    expect(scorecard).toContain('branches: [main]');
    const publish = today('.github/workflows/publish.yml');
    expect(publish).toContain('id-token: write');
    expect(publish).toContain(
      'Trusted publishing is configured per-package on npm; no NPM_TOKEN needed.'
    );
    const provenance = today('.github/workflows/release-provenance.yml');
    expect(provenance).toContain('gh release upload');
    expect(provenance).toContain('upload-assets: true');
    expect(today('CONTRIBUTING.md')).toContain(
      '`required_signatures.enabled:\ntrue`'
    );
    expect(today('SECURITY.md')).toContain(
      'acknowledge reports within 5 business days'
    );
    expect(today('renovate.json')).toContain('helpers:pinGitHubActionDigests');
    expect(today('.github/workflows/codeql.yml')).toContain(
      'github/codeql-action'
    );
  });

  it('publishes every package under MIT', () => {
    const nx = JSON.parse(today('nx.json'));
    for (const project of nx.release.groups.publishable.projects as string[]) {
      expect(
        JSON.parse(today(`libs/${project}/package.json`)).license,
        project
      ).toBe('MIT');
    }
    expect(today('LICENSE').startsWith('MIT License')).toBe(true);
  });

  it('dates the license history the post gives', () => {
    // The last commit on June 24: the repository was MIT, the chat package was not.
    const graded = git(
      'rev-list',
      '-1',
      '--first-parent',
      '--before=2026-06-25T00:00:00Z',
      'HEAD'
    ).trim();
    const at = (path: string) => git('show', `${graded}:${path}`);
    expect(at('LICENSE').startsWith('MIT License')).toBe(true);
    expect(JSON.parse(at('libs/chat/package.json')).license).toBe(
      'PolyForm-Noncommercial-1.0.0 OR LicenseRef-Threadplane-Commercial'
    );
    const move = git(
      'log',
      '--first-parent',
      '--format=%ad %s',
      '--date=short',
      '--grep=move all packages to MIT',
      'HEAD'
    ).trim();
    expect(move).toBe('2026-08-30 feat: move all packages to MIT (#881)');
    expect(post).toContain(
      'On June 24, one package, `@threadplane/chat`, still shipped under a noncommercial-or-commercial license.'
    );
    expect(post).toContain(
      'Every published package has been MIT since August 30.'
    );
  });
});

describe('HVTrust figures, against the post', () => {
  it('states what the scenario holds', () => {
    expect(post).toContain(`with a score of ${s.score} out of 100`);
    expect(post).toContain(
      `An OpenSSF Scorecard of ${s.readings.scorecard} out of 10.`
    );
    expect(post).toContain(
      `${s.readings.signedCommits} of recent commits signed.`
    );
    expect(post).toContain(
      `We had ${s.readings.stars} GitHub stars when we were graded.`
    );
    expect(post).toContain(
      `add up to ${s.evidencePoints} of their ${s.evidenceWeight} points`
    );
    expect(post).toContain(
      `${
        signal('scorecard').points
      } points, because it counts in both Safety and Transparency`
    );
    expect(post).toContain(
      `Provenance comes next at ${signal('provenance').points}`
    );
    expect(post).toContain(`A score of ${s.gradeBands.A} or more is an A.`);
    for (const d of [...s.dimensions, ...s.rest]) {
      expect(post).toContain(`- **${d.name}**, ${d.weight} points:`);
    }
    expect(post).toContain('every Tuesday and on every push to `main`');
    expect(design).toContain('**penalties** = −10 if no push in >365 days');
    expect(design).toContain(
      '**confidence** = present÷applicable signal types'
    );
    expect(post).toContain(
      "a project that hasn't pushed in a year loses 10 points"
    );
  });

  it('links pages that exist', () => {
    expect(missingPages(post)).toEqual([]);
  });

  it('the figures render literals rather than building words around values', () => {
    for (const file of ['SignalPointsFigure.tsx', 'SignalSourcesFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter(
          (body) =>
            body.includes('${') &&
            /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, ''))
        );
      expect(phrases, file).toEqual([]);
    }
  });
});
