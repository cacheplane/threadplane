import type {
  AnswerUiAgentContext,
  AnswerUiCapability,
  AnswerUiFollowUp,
  AnswerUiFollowUpProposal,
  AnswerUiInstructionPlan,
  AnswerUiProposal,
  AnswerUiSemanticIntent,
  AnswerUiSemanticProposal,
} from './types';
import type { AnswerUiControlKind } from '../../src/settings';

const kinds = new Set<AnswerUiControlKind>(['number', 'toggle', 'choice', 'text', 'action', 'drag', 'scrub']);

/** Require a recognized inventory for the reply identified by the caller. */
export function inventory({ previousBlock, previousMessage, rendered }: AnswerUiAgentContext) {
  if (previousBlock !== true || typeof previousMessage !== 'string' || !previousMessage ||
      !rendered || rendered.message !== previousMessage || typeof rendered.changed !== 'boolean') return;
  const { controls } = rendered;
  if (!Array.isArray(controls) || !controls.length || controls.length > kinds.size ||
      new Set(controls).size !== controls.length) return;
  for (const kind of controls) if (!kinds.has(kind)) return;
  return { controls: [...controls], changed: rendered.changed };
}

type SemanticPolicy = {
  prefix: string;
  goals: Record<AnswerUiSemanticIntent['goals'][number], string>;
  subjects: Record<AnswerUiSemanticIntent['subjects'][number], readonly AnswerUiCapability[]>;
  interaction: Record<AnswerUiSemanticIntent['interaction'], string>;
  constraints: Record<AnswerUiSemanticIntent['constraints'][number], string>;
};

// No question text, patterns, tool payloads or control values enter this path.
type AgentCatalog = {
  version: number;
  start: string;
  core: string;
  groups: { name: AnswerUiCapability; text: string; agentText?: string }[];
  semantic: SemanticPolicy;
  followUpIntent?: Record<AnswerUiFollowUp | 'previous' | 'changed', string>;
  agentIntent: {
    end: string;
    guidance: Record<AnswerUiInstructionPlan['decision'], string>;
  };
};

const filled = (value: unknown) => typeof value === 'string' && value.trim() !== '';

const operations = ['explain', 'inspect', 'modify', 'replace'] as const;
const phrases = [...operations, 'previous', 'changed'] as const;

function catalogGroups({ version, start, core, groups, agentIntent, semantic, followUpIntent }: AgentCatalog) {
  const guidance = agentIntent?.guidance;
  const known = new Set<AnswerUiCapability>();
  const invalid = 'Missing or invalid agentIntent. Regenerate the Answer UI catalog.';
  if (version !== 1 || !filled(start) || !filled(core) || !filled(agentIntent?.end) ||
      Object.keys(agentIntent).length !== 2 || !guidance || Object.keys(guidance).length !== 4 ||
      ![guidance.defer, guidance.prose, guidance['prose+block'], guidance.block].every(filled) ||
      !Array.isArray(groups) || !groups.length) throw Error(invalid);
  for (const group of groups) {
    if (!filled(group?.name) || !filled(group.text) || known.has(group.name) ||
        (group.agentText !== undefined && !filled(group.agentText))) throw Error(invalid);
    known.add(group.name);
  }
  if (semantic !== undefined) checkSemanticCatalog(semantic, known);
  if (followUpIntent !== undefined && (!followUpIntent || Object.keys(followUpIntent).length !== phrases.length ||
      !phrases.every(key => filled(followUpIntent[key])))) throw Error(invalid);
  return known;
}

function validGroups(value: unknown, known: Set<AnswerUiCapability>): value is readonly AnswerUiCapability[] {
  if (!Array.isArray(value) || value.length > known.size || new Set(value).size !== value.length)
    return false;
  for (const name of value) if (!known.has(name)) return false;
  return true;
}

const validId = (id: unknown) => typeof id === 'string' && id.length <= 256 && filled(id);
const identity = ['version', 'turnId', 'invocationId'];
const formatKeys = [...identity, 'format'];
const semanticKeys = [...identity, 'goals', 'subjects', 'interaction', 'constraints'];
const followUpKeys = [...semanticKeys, 'previousMessage', 'followUp'];

function checkSemanticCatalog(policy: SemanticPolicy, known: Set<AnswerUiCapability>) {
  const invalid = 'Missing or invalid semantic policy. Regenerate the Answer UI catalog.';
  if (!filled(policy?.prefix) || Object.keys(policy).length !== 5) throw Error(invalid);
  for (const field of ['goals', 'subjects', 'interaction', 'constraints'] as const) {
    const map = policy[field];
    if (!map || typeof map !== 'object' || Array.isArray(map) || !Object.keys(map).length) throw Error(invalid);
    for (const [key, value] of Object.entries(map)) {
      if (!filled(key)) throw Error(invalid);
      if (field === 'interaction' && key === 'unspecified' && value === '') continue;
      if (field === 'subjects' ? !validGroups(value, known) : !filled(value)) throw Error(invalid);
    }
  }
}

const member = (value: unknown, map: object) => typeof value === 'string' && Object.hasOwn(map, value);

function validList(value: unknown, map: object, minimum = 0) {
  if (!Array.isArray(value) || value.length < minimum || value.length > 3 || new Set(value).size !== value.length)
    return false;
  for (const key of value) if (!member(key, map)) return false;
  return true;
}

type Proposal = AnswerUiProposal | AnswerUiSemanticProposal | AnswerUiFollowUpProposal;

function validProposal(
  value: unknown, known: Set<AnswerUiCapability>, { semantic: policy, followUpIntent }: AgentCatalog
): value is Proposal {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proposal = value as Partial<Proposal>;
  if (!validId(proposal.turnId) || !validId(proposal.invocationId)) return false;
  if (proposal.version === 2 || proposal.version === 3) {
    if (proposal.version === 3 && (!followUpIntent || !validId(proposal.previousMessage) ||
        !proposal.followUp || !operations.includes(proposal.followUp))) return false;
    const keys = proposal.version === 3 ? followUpKeys : semanticKeys;
    return policy !== undefined && Object.keys(value).length === keys.length &&
      keys.every(key => Object.hasOwn(value, key)) &&
      validList(proposal.goals, policy.goals, 1) && validList(proposal.subjects, policy.subjects) &&
      member(proposal.interaction, policy.interaction) && validList(proposal.constraints, policy.constraints);
  }
  if (proposal.version !== 1 || !formatKeys.every(key => Object.hasOwn(value, key)) ||
      Object.keys(value).some(key => key !== 'capabilities' && !formatKeys.includes(key))) return false;
  const { format, capabilities } = proposal;
  return (format === 'prose' || format === 'prose+block' || format === 'block') &&
    (capabilities === undefined || validGroups(capabilities, known));
}

function observation(
  { goals, interaction, constraints, followUp }: NonNullable<AnswerUiInstructionPlan['semantic']>,
  { semantic: policy, followUpIntent }: AgentCatalog, changed = false,
) {
  const prefix = followUp && followUpIntent
    ? followUpIntent[followUp] + (changed ? followUpIntent.changed : followUpIntent.previous)
    : policy.prefix;
  const phrases = [
    ...goals.map(goal => policy.goals[goal]), policy.interaction[interaction],
    ...constraints.map(constraint => policy.constraints[constraint]),
  ].filter(Boolean);
  return phrases.length ? [prefix + phrases.join(', ')] : [];
}

/** Resolve a proposal against host-supplied identity and trusted catalog fragments. */
export function agentPlan(
  context: AnswerUiAgentContext, catalog: AgentCatalog, presentation?: () => string | undefined,
): AnswerUiInstructionPlan {
  const known = catalogGroups(catalog);
  const { start, core, agentIntent: policy } = catalog;
  const { proposal, capabilities } = context;
  // A malformed host limit never opens access to additional groups.
  const host = validGroups(capabilities, known) ? capabilities : [];
  let selected = host;
  let semantic: AnswerUiInstructionPlan['semantic'];
  let rendered: AnswerUiInstructionPlan['rendered'];
  let decision: AnswerUiInstructionPlan['decision'] = 'defer';
  let reason: AnswerUiInstructionPlan['reason'] = 'no-proposal';
  if (proposal !== undefined) {
    if (!validProposal(proposal, known, catalog)) {
      reason = 'invalid-proposal';
    } else if (proposal.turnId !== context.turnId || proposal.invocationId !== context.invocationId ||
        (proposal.version === 3 && (context.previousBlock !== true || context.previousMessage !== proposal.previousMessage))) {
      reason = 'stale-proposal';
    } else if (proposal.version === 2 || proposal.version === 3) {
      reason = 'accepted';
      const { goals, subjects, interaction, constraints } = proposal;
      semantic = { goals: [...goals], subjects: [...subjects], interaction, constraints: [...constraints] };
      if (proposal.version === 3) {
        semantic = { ...semantic, followUp: proposal.followUp };
        rendered = inventory(context);
      }
      const relevant = semantic.subjects.flatMap(subject => catalog.semantic.subjects[subject]);
      selected = capabilities === undefined ? relevant : host.filter(name => relevant.includes(name));
    } else if (capabilities !== undefined && proposal.capabilities?.some(name => !host.includes(name))) {
      reason = 'unavailable-capability';
    } else {
      reason = 'accepted';
      decision = proposal.format;
      if (capabilities === undefined && proposal.capabilities) selected = proposal.capabilities;
    }
  }

  const groups = decision === 'prose' ? [] : catalog.groups.filter(group => selected.includes(group.name));
  const contract = decision === 'prose' ? [] : [core, ...groups.map(group => group.agentText ?? group.text), policy.end];
  if (semantic) contract.push(...observation(semantic, catalog, rendered?.changed));
  const guidance = decision === 'defer' ? presentation?.() ?? policy.guidance.defer : policy.guidance[decision];
  return {
    decision,
    source: decision === 'defer' ? 'model' : 'agent',
    reason,
    ...(semantic && { semantic }),
    ...(rendered && { rendered }),
    capabilities: groups.map(group => group.name),
    instructions: [start, ...contract, guidance].join('\n\n'),
  };
}
