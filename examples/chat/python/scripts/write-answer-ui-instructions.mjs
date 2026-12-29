/**
 * Regenerate the full Answer UI instructions and the catalog of fragments
 * that the Python graph selects from on each turn.
 *
 *   npx nx run examples-chat-python:answer-ui-instructions
 *
 * Read and validate both outputs before replacing either file.
 *   --out <file>     write here and to the sibling .json file (tests)
 *   -- <command...>  append --message or --catalog to this command (tests)
 */
import { spawnSync } from 'node:child_process';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const engine = resolve(repoRoot, 'libs/answer-ui');

const args = process.argv.slice(2);
const split = args.indexOf('--');
const own = split < 0 ? args : args.slice(0, split);
const given = split < 0 ? [] : args.slice(split + 1);
const outAt = own.indexOf('--out');
const out = resolve(
  outAt >= 0 && own[outAt + 1]
    ? own[outAt + 1]
    : resolve(repoRoot, 'examples/chat/python/src/prompts/answer_ui_message_instructions.txt')
);
const command = given.length
  ? given
  : [
      process.execPath,
      resolve(repoRoot, 'node_modules/tsx/dist/cli.mjs'),
      'package/cli.ts',
      'instructions',
    ];

function refuse(reason) {
  console.error(`${reason}\nBoth prompt files were left as they were.`);
  process.exit(1);
}

function read(flag) {
  const run = spawnSync(command[0], [...command.slice(1), flag], {
    cwd: given.length ? process.cwd() : engine,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (run.error) refuse(run.error.message);
  if (run.status !== 0)
    refuse(`instructions ${flag} failed (${run.signal ?? `exit ${run.status}`}).`);
  return run.stdout;
}

const text = read('--message');
if (!text.includes('```answer-ui-v1\n'))
  refuse('The instructions command did not print the message instructions.');

const json = read('--catalog');
let catalog;
try {
  catalog = JSON.parse(json);
} catch {
  refuse('Expected a JSON catalog.');
}
const strings = (entry, fields) =>
  fields.every((key) => typeof entry?.[key] === 'string' && entry[key].trim());
const nonempty = (list) => Array.isArray(list) && list.length > 0;
function pattern(source) {
  if (typeof source !== 'string' || !source) return false;
  try {
    new RegExp(source, 'u');
    return true;
  } catch {
    return false;
  }
}
const entries = (list) => nonempty(list) && list.every((entry) =>
  strings(entry, ['name', 'text']) && (entry.pattern === '' || pattern(entry.pattern)));

function validFollowUp(follow, modes) {
  if (follow === undefined) return true; // Original v1 catalogs.
  const names = new Set(modes.map((mode) => mode.name));
  const validRule = (rule) =>
    nonempty(rule?.from) && rule.from.every((name) => names.has(name)) && names.has(rule.to) &&
    pattern(rule.current) && (rule.previous === undefined || pattern(rule.previous)) &&
    (rule.afterBlock === undefined || rule.afterBlock === true);
  const conditions = ['number', 'toggle', 'choice', 'text', 'action', 'drag', 'scrub', 'controls', 'changed'];
  return names.size === modes.length && pattern(follow?.reset) && nonempty(follow.rules) &&
    follow.rules.every((rule) => validRule(rule) && rule.rendered === undefined) &&
    (follow.renderedRules === undefined || (Array.isArray(follow.renderedRules) &&
      follow.renderedRules.every((rule) => validRule(rule) && conditions.includes(rule.rendered))));
}
function validPolicy(policy) {
  return strings(policy, ['end']) && entries(policy.modes) && policy.modes.at(-1).pattern === '' &&
    policy.modes.every((mode) => mode.renderedText === undefined || strings(mode, ['renderedText'])) &&
    policy.modes.every((mode) => mode.withoutControls === undefined ||
      (strings(mode, ['withoutControls']) && pattern(mode.withoutControls))) &&
    validFollowUp(policy.followUp, policy.modes);
}
function validExamples(policy, base) {
  if (policy.examples === undefined) return true;
  const examples = policy.examples;
  return strings(policy, ['example']) && base.core.includes(policy.example) &&
    examples && typeof examples === 'object' && !Array.isArray(examples) &&
    Object.keys(examples).every(name => base.groups.some(group => group.name === name) &&
      strings(examples, [name]));
}
function validAgentIntent(policy, groups) {
  const decisions = ['defer', 'prose', 'prose+block', 'block'];
  return strings(policy, ['end']) && Object.keys(policy).length === 2 &&
    strings(policy.guidance, decisions) && Object.keys(policy.guidance).length === decisions.length &&
    new Set(groups.map(group => group.name)).size === groups.length &&
    groups.every(group => group.agentText === undefined || strings(group, ['agentText']));
}
function validSemantic(policy, groups) {
  const fields = ['goals', 'subjects', 'interaction', 'constraints'];
  if (!strings(policy, ['prefix']) || Object.keys(policy).length !== fields.length + 1) return false;
  const known = new Set(groups.map(group => group.name));
  return fields.every(field => {
    const map = policy[field];
    if (!map || typeof map !== 'object' || Array.isArray(map) || !Object.keys(map).length) return false;
    return Object.entries(map).every(([key, value]) => {
      if (!key.trim()) return false;
      if (field === 'subjects')
        return Array.isArray(value) && new Set(value).size === value.length && value.every(name => known.has(name));
      return strings(map, [key]) || (field === 'interaction' && key === 'unspecified' && value === '');
    });
  });
}
const followUpPhrases = ['explain', 'inspect', 'modify', 'replace', 'previous', 'changed'];
if (catalog?.version !== 1 || !strings(catalog, ['start', 'core']) || !entries(catalog.groups) ||
    (catalog.followUpIntent !== undefined && (!catalog.semantic || !strings(catalog.followUpIntent, followUpPhrases) ||
      Object.keys(catalog.followUpIntent).length !== followUpPhrases.length)) ||
    (catalog.agentIntent !== undefined && !validAgentIntent(catalog.agentIntent, catalog.groups)) ||
    (catalog.semantic !== undefined && (!catalog.agentIntent || !validSemantic(catalog.semantic, catalog.groups))) ||
    !validPolicy(catalog) || (catalog.modelIntent !== undefined &&
      (!catalog.modelIntent?.followUp || !validPolicy(catalog.modelIntent) ||
        !validExamples(catalog.modelIntent, catalog))))
  refuse('Incomplete or unsupported instruction catalog.');

// Stage both beside their targets. Each rename publishes a complete file.
const files = [[out, text], [out.replace(/\.txt$/, '') + '.json', json]];
const draft = (path) => `${path}.${process.pid}.tmp`;
try {
  for (const [path, content] of files) writeFileSync(draft(path), content, 'utf8');
  for (const [path] of files) renameSync(draft(path), path);
} finally {
  for (const [path] of files) rmSync(draft(path), { force: true });
}
for (const [path, content] of files)
  console.log(`Wrote ${path} (${Buffer.byteLength(content)} bytes).`);
