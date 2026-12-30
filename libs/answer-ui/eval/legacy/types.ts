import type { agentCatalog, AnswerUiCapability } from '../../server/agent-catalog';
import type { AnswerUiRendered } from '../../src/settings';

export type { AnswerUiCapability, AnswerUiRendered };

type Vocabulary = typeof agentCatalog.vocabulary;
export type AnswerUiFollowUp = Vocabulary['followUp'][number];

/** A preference already available from an agent step for this answer call. */
export type AnswerUiProposal = {
  readonly version: 1;
  readonly turnId: string;
  readonly invocationId: string;
  readonly format: 'prose' | 'prose+block' | 'block';
  readonly capabilities?: readonly AnswerUiCapability[];
};

export type AnswerUiSemanticIntent = {
  readonly goals: readonly Vocabulary['goals'][number][];
  readonly subjects: readonly Vocabulary['subjects'][number][];
  readonly interaction: Vocabulary['interaction'][number];
  readonly constraints: readonly Vocabulary['constraints'][number][];
};

/** Current observations that leave presentation to the answering model. */
export type AnswerUiSemanticProposal = AnswerUiSemanticIntent & {
  readonly version: 2;
  readonly turnId: string;
  readonly invocationId: string;
};

/** A current observation about one specific preceding Answer UI reply. */
export type AnswerUiFollowUpProposal = AnswerUiSemanticIntent & {
  readonly version: 3;
  readonly turnId: string;
  readonly invocationId: string;
  readonly previousMessage: string;
  readonly followUp: AnswerUiFollowUp;
};

/** Server options for the rule-free agent route. */
export interface AnswerUiAgentContext {
  /** Active user turn. Both IDs are nonblank strings of at most 256 UTF-16 units. */
  readonly turnId?: string;
  /** Use a fresh host ID on every branch, retry and invocation after tools. */
  readonly invocationId?: string;
  /** A format (v1), semantic (v2) or follow-up (v3) proposal. Omit in ordinary chat. */
  readonly proposal?: unknown;
  /** The host found a complete block in the immediately preceding reply. */
  readonly previousBlock?: boolean;
  /** That reply's ID from the active branch. Never derive it from the proposal or settings. */
  readonly previousMessage?: string;
  /** Optional untrusted evidence from settings.rendered() for that reply. */
  readonly rendered?: AnswerUiRendered;
  /**
   * Groups available to the model. A semantic proposal narrows these by subject.
   * Pass [] for core only. If omitted, a proposal can supply known groups.
   */
  readonly capabilities?: readonly AnswerUiCapability[];
}

/** Guidance for one answer call. The host separately controls execution. */
export interface AnswerUiInstructionPlan {
  readonly decision: 'defer' | AnswerUiProposal['format'];
  readonly source: 'model' | 'agent';
  readonly reason: 'no-proposal' | 'accepted' | 'invalid-proposal' | 'stale-proposal' | 'unavailable-capability';
  /** Present only for accepted observations. The decision remains 'defer'. */
  readonly semantic?: AnswerUiSemanticIntent & { readonly followUp?: AnswerUiFollowUp };
  /** Only for accepted follow-ups with a matching inventory. Contains no IDs or values. */
  readonly rendered?: Pick<AnswerUiRendered, 'controls' | 'changed'>;
  readonly capabilities: readonly AnswerUiCapability[];
  readonly instructions: string;
}

/** Server selection policy and optional evidence about the preceding reply. */
export interface AnswerUiSelection extends AnswerUiAgentContext {
  /** 'agent' uses host or proposal groups. 'model' keeps the legacy hybrid. */
  readonly intent?: 'rules' | 'model' | 'agent';
  /** With 'agent', optionally apply local presentation guidance when no format was proposed. Defaults to 'model'. */
  readonly presentation?: 'model' | 'rules';
}
