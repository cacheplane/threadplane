#!/usr/bin/env node

/**
 * Does this cap own one of the nx-affected projects?
 *
 * A cap is two independent nx projects — the Angular app that owns the `e2e`
 * target and the python backend it talks to — with no edge between them in the
 * project graph. Matching only on the Angular name made a python-only change
 * look unattributed, which main() answers with the full fleet.
 *
 * @param {{angular: string, pythonName?: string}} cap
 * @param {Set<string>} affectedNames
 * @returns {boolean}
 */
export function isCapAffected(cap, affectedNames) {
  if (affectedNames.has(cap.angular)) return true;
  // Guard the falsy case: caps with a Node-hosted backend carry '' here, and
  // `affectedNames` must never be probed with an empty key.
  return Boolean(cap.pythonName) && affectedNames.has(cap.pythonName);
}

/**
 * Pure-function classifier for the cockpit-e2e matrix.
 *
 * @param {Array<{angular: string, python: string, pythonName: string}>} allCockpitCaps
 *        All cockpit angular projects with an e2e target, paired with
 *        their python sibling path and project name. Derived from the
 *        project graph by the CLI wrapper (or hard-coded in tests).
 * @param {Set<string>} affectedNames
 *        Set of project names nx-affected returned for this diff.
 * @param {{fullFleet: boolean}} opts
 *        fullFleet=true forces all caps regardless of affected. Set by
 *        the CLI on push events and on the empty-affected fallback.
 * @returns {Array<{angular: string, python: string}>}
 *        Caps to dispatch as matrix entries, preserving the order of
 *        `allCockpitCaps`.
 */
export function selectCockpitCaps(allCockpitCaps, affectedNames, { fullFleet }) {
  if (fullFleet) return allCockpitCaps;
  return allCockpitCaps.filter((cap) => isCapAffected(cap, affectedNames));
}

// Measured on hosted runners: a React cap builds its app and runs more cases.
const capSeconds = cap => cap.angular.endsWith('-react') ? 55 : 30;
const capBackend = cap => cap.angular.replace(/-(?:angular|react)$/, '');
const SHARD_SECONDS = 500;
const MAX_SHARDS = 7;

/**
 * Pack caps onto a few runners. Most of a one-cap job was setup, and with
 * about 85 caps the setup alone held the 20 hosted slots for most of an hour.
 *
 * The Angular and React examples of one capability bind the same backend
 * ports, so they never share a shard: a shard runs its caps concurrently.
 *
 * @param {Array<{angular: string, python: string}>} caps
 * @returns {Array<{index: number, caps: string, react: string, python: string}>}
 *          Comma-separated Nx projects, and space-separated Python directories.
 */
export function planCockpitShards(caps) {
  if (caps.length === 0) return [];
  const backends = caps.map(capBackend);
  const siblings = new Set(backends).size < backends.length;
  const total = caps.reduce((sum, cap) => sum + capSeconds(cap), 0);
  const count = Math.max(siblings ? 2 : 1, Math.min(MAX_SHARDS, Math.ceil(total / SHARD_SECONDS)));
  const shards = Array.from({ length: count }, () => ({ seconds: 0, caps: [] }));
  const heaviestFirst = [...caps].sort((a, b) => capSeconds(b) - capSeconds(a) || a.angular.localeCompare(b.angular));
  for (const cap of heaviestFirst) {
    const shard = shards
      .filter(({ caps: placed }) => !placed.some(other => capBackend(other) === capBackend(cap)))
      .sort((a, b) => a.seconds - b.seconds)[0];
    shard.caps.push(cap);
    shard.seconds += capSeconds(cap);
  }
  return shards.map(({ caps: placed }, index) => ({
    index: index + 1,
    caps: placed.map(cap => cap.angular).join(','),
    react: placed.map(cap => cap.angular).filter(name => name.endsWith('-react')).join(','),
    python: [...new Set(placed.map(cap => cap.python).filter(Boolean))].join(' '),
  }));
}

const SHARED_SETUP_FILES = new Set([
  '.github/actions/runner-resources/action.yml', '.github/actions/runner-resources/measure.cjs',
  'scripts/runner-resources.spec.mjs',
  '.github/workflows/ci.yml', '.github/actions/setup-workspace/action.yml', 'package.json', 'package-lock.json', '.npmrc', 'binding.gyp',
  'scripts/cockpit-matrix.mjs', 'scripts/cockpit-matrix.spec.mjs',
]);

// Match the root npm workspace globs, excluding packaged-consumer fixtures.
// Tests enumerate every locked workspace so new patterns cannot be missed.
const WORKSPACE_INSTALL_INPUT = /^(?:(?:packages|apps|libs)\/[^/]+|marketing\/(?:assets|channels|queue))\/(?:package\.json|binding\.gyp|install\/postinstall\.cjs)$/;

export function requiresFullCockpitFleet(changedFiles) {
  return changedFiles.some(file => {
    const normalized = file.replace(/^\.\//, '');
    return SHARED_SETUP_FILES.has(normalized) || WORKSPACE_INSTALL_INPUT.test(normalized);
  });
}

// ── CLI wrapper ────────────────────────────────────────────────────────────
// Only runs when invoked as a script (not when imported by tests).
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isEntryPoint } from './entry-point.mjs';
import path from 'node:path';

function parseArgs(argv) {
  const out = { base: null, head: null, fullFleet: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') out.base = argv[++i];
    else if (a === '--head') out.head = argv[++i];
    else if (a === '--full-fleet') out.fullFleet = argv[++i] === 'true';
  }
  return out;
}

function nxJson(args) {
  const stdout = execFileSync('npx', ['nx', ...args, '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return JSON.parse(stdout);
}

// Walk cockpit/ directly, finding Angular and React frontend projects. Reading
// project.json from disk is ~100x faster than `nx show project <name> --json`
// per project (no nx CLI overhead, no project graph compute).
//
// Each candidate is kept iff its project.json has a targets.e2e key.
// The python sibling path is derived by replacing /angular or /react with /python in
// the directory path (convention: cockpit/<topic>/<cap>/{angular,react,python}).
export function deriveCockpitCaps(
  repoRoot = path.resolve(fileURLToPath(import.meta.url), '..', '..')
) {
  const cockpitDir = path.join(repoRoot, 'cockpit');
  const caps = [];

  function walk(dir) {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = path.join(dir, name);
      let s;
      try {
        s = statSync(full);
      } catch {
        continue;
      }
      if (!s.isDirectory()) continue;
      if (name === 'node_modules' || name.startsWith('.')) continue;

      // If this dir is an Angular or React frontend project, check
      // for project.json; otherwise recurse.
      if (['angular', 'react'].includes(path.basename(full))) {
        const projectJsonPath = path.join(full, 'project.json');
        try {
          const meta = JSON.parse(readFileSync(projectJsonPath, 'utf8'));
          if (!meta.targets?.e2e) continue;
          const angularName = meta.name;
          if (typeof angularName !== 'string') continue;
          // Derive python sibling: same parent dir, swap angular -> python.
          // A cap without a python sibling on disk (Node-hosted backend,
          // e.g. rt-mastra) gets python: '' — ci.yml guards the uv/venv
          // steps on that being non-empty.
          const relAngular = path.relative(repoRoot, full); // e.g. cockpit/chat/messages/angular
          const relPython = relAngular.replace(/\/(?:angular|react)$/, '/python');
          const hasPython = (() => {
            try {
              return statSync(path.join(repoRoot, relPython)).isDirectory();
            } catch {
              return false;
            }
          })();
          // Read the python sibling's own project.json for its nx name rather
          // than deriving one from the path — the name is what nx-affected
          // reports, and a convention-derived guess would fail open (no match
          // → full fleet) without ever saying so.
          const pythonName = (() => {
            if (!hasPython) return '';
            try {
              const sibling = JSON.parse(
                readFileSync(
                  path.join(repoRoot, relPython, 'project.json'),
                  'utf8',
                ),
              );
              return typeof sibling.name === 'string' ? sibling.name : '';
            } catch {
              return '';
            }
          })();
          // Preserve the CI matrix field name; it now holds either frontend.
          caps.push({
            angular: angularName,
            python: hasPython ? relPython : '',
            pythonName,
          });
        } catch {
          // No project.json or invalid JSON — skip silently.
        }
        continue;
      }

      walk(full);
    }
  }

  walk(cockpitDir);
  caps.sort((a, b) => a.angular.localeCompare(b.angular));
  return caps;
}

function loadAffectedNames(base, head) {
  return new Set(
    nxJson(['show', 'projects', '--affected', `--base=${base}`, `--head=${head}`]),
  );
}

function emitOutput(name, value) {
  const record = `${name}=${value}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, record);
  else process.stdout.write(record);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sharedSetupChanged = !args.fullFleet && requiresFullCockpitFleet(
    execFileSync('git', ['diff', '--no-renames', '--name-only', args.base, args.head], { encoding: 'utf8' })
      .split('\n').filter(Boolean),
  );
  const fullFleet = args.fullFleet || sharedSetupChanged;
  const allCaps = deriveCockpitCaps();

  let affected;
  if (fullFleet) {
    affected = new Set();
  } else {
    affected = loadAffectedNames(args.base, args.head);
  }

  // Empty-affected fallback: when scope says e2e is required but nx
  // didn't attribute any cap (lib fanout), run all caps.
  const haveAnyCockpitAffected = allCaps.some((c) => isCapAffected(c, affected));
  const effectiveFullFleet = fullFleet || !haveAnyCockpitAffected;

  const selected = selectCockpitCaps(allCaps, affected, {
    fullFleet: effectiveFullFleet,
  });

  emitOutput('shards', JSON.stringify(planCockpitShards(selected)));
}

// Only invoke main when run directly, not when imported.
if (isEntryPoint(import.meta.url)) {
  main();
}
