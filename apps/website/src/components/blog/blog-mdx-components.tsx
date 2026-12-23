import type { ComponentProps, ComponentType } from 'react';
import { Pre } from '../docs/mdx/CodeBlock';
import { BeforeAfter } from './figures/BeforeAfter';
import { Figure } from './figures/Figure';
import { TrialGrid } from './figures/TrialGrid';
import { PromptTrialsFigure } from './figures/traces/PromptTrialsFigure';
// Batch 7 (Releases and trust): server figures, no JavaScript
import { ActivitySlotFigure } from './figures/release-0-3-0/ActivitySlotFigure';
import { SignalSourcesFigure } from './figures/hvtrust/SignalSourcesFigure';

// Client figures come from `lazy-figures`, which loads each on demand.
import {
  ApprovalRaceFigure,
  CodeResult,
  NumberToChartFigure,
  PickerFigure,
  RetryTraceFigure,
  ServerCallFigure,
  TwoDevicesFigure,
} from './figures/lazy-figures';
// Batch 1 (Approvals)
import {
  ActionSurfaceFigure,
  CleanupReplayFigure,
  DashboardUpdateFigure,
  PauseCodeFigure,
  RefundPathsFigure,
  StaleCardFigure,
  ThreeQuestionsFigure,
  UncertainOutcomeFigure,
} from './figures/lazy-figures';

// Batch 2 (Runtimes): server figures render here; client figures load on demand.
import { RequestPathFigure } from './figures/runtime-required/RequestPathFigure';
import { SnapshotStateFigure } from './figures/runtime-swap/SnapshotStateFigure';
import {
  CredentialHopFigure,
  PauseReplayFigure,
  PauseTransportFigure,
  SessionSwapFigure,
} from './figures/lazy-figures';

// Batch 3 (Tutorials)
import { TwoReadsFigure } from './figures/langgraph-tutorial/TwoReadsFigure';
import { AgentCorePathFigure } from './figures/strands-tutorial/AgentCorePathFigure';
import {
  ReadingListRunsFigure,
  ReadingListToolsFigure,
  StrandsStreamFigure,
  ThreadUrlFigure,
} from './figures/lazy-figures';

// Batch 4 (Concepts)
import { SideBySide, SideBySidePane } from './figures/SideBySide';
import {
  ContractFigure,
  DropFigure,
  ObserverFigure,
  OwnershipFigure,
  TwoScreensFigure,
} from './figures/lazy-figures';

// Batch 5: Contracts and APIs
import {
  AgentTurnFigure,
  DoorsFigure,
  PressFigure,
  SameCardFigure,
  ThreadSwitchFigure,
} from './figures/lazy-figures';

// Batch 6: production and testing posts
import {
  AttributionFigure,
  DenominatorFigure,
  EndpointFigure,
  FailureFigure,
  FixtureOrderFigure,
  MidStreamFigure,
  RewardClockFigure,
  RunStateFigure,
  SubgraphStreamFigure,
} from './figures/lazy-figures';

// Batch 7 (Releases and trust): client figures, loaded on demand
import {
  FailureKindsFigure,
  OneContractFigure,
  RunEndingsFigure,
  SignalPointsFigure,
} from './figures/lazy-figures';
// Batch 8 (Foundations)
import {
  LangGraphStreamFigure,
  BufferedProxyFigure,
  RoundTripFigure,
  ServerMistakesFigure,
  RefundPlacementFigure,
  ReturnFigure,
  TwoWiresFigure,
  AnswerOnceFigure,
} from './figures/lazy-figures';

// What is a trajectory model
import { AskTheRunFigure, QuestionPickerFigure } from './figures/lazy-figures';

/**
 * MDX components only blog posts get. `MdxRenderer` merges these over the
 * docs set when it renders with `variant="blog"`, so docs pages never see
 * them and an override here (such as `pre`) never changes a docs page.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const blogMdxComponents: Record<string, ComponentType<any>> = {
  pre: (props: ComponentProps<typeof Pre>) => <Pre {...props} chrome />,
  Figure,
  BeforeAfter,
  TrialGrid,
  CodeResult,
  RetryTraceFigure,
  PickerFigure,
  PromptTrialsFigure,
  ServerCallFigure,
  TwoDevicesFigure,
  NumberToChartFigure,
  ApprovalRaceFigure,
  // Batch 1 (Approvals)
  ThreeQuestionsFigure,
  CleanupReplayFigure,
  PauseCodeFigure,
  StaleCardFigure,
  RefundPathsFigure,
  UncertainOutcomeFigure,
  DashboardUpdateFigure,
  ActionSurfaceFigure,
  // Batch 2 (Runtimes)
  PauseReplayFigure,
  SnapshotStateFigure,
  SessionSwapFigure,
  PauseTransportFigure,
  RequestPathFigure,
  CredentialHopFigure,
  // Batch 3 (Tutorials)
  StrandsStreamFigure,
  AgentCorePathFigure,
  ReadingListRunsFigure,
  ReadingListToolsFigure,
  ThreadUrlFigure,
  TwoReadsFigure,
  // Batch 4 (Concepts)
  SideBySide,
  SideBySidePane,
  OwnershipFigure,
  ContractFigure,
  DropFigure,
  TwoScreensFigure,
  ObserverFigure,
  // Batch 5: Contracts and APIs
  SameCardFigure,
  PressFigure,
  AgentTurnFigure,
  ThreadSwitchFigure,
  DoorsFigure,
  // Batch 6: production and testing posts
  RewardClockFigure,
  DenominatorFigure,
  RunStateFigure,
  FailureFigure,
  SubgraphStreamFigure,
  AttributionFigure,
  FixtureOrderFigure,
  MidStreamFigure,
  EndpointFigure,
  // Batch 7 (Releases and trust)
  OneContractFigure,
  FailureKindsFigure,
  RunEndingsFigure,
  ActivitySlotFigure,
  SignalPointsFigure,
  SignalSourcesFigure,
  // Batch 8 (Foundations)
  LangGraphStreamFigure,
  BufferedProxyFigure,
  RoundTripFigure,
  ServerMistakesFigure,
  RefundPlacementFigure,
  ReturnFigure,
  TwoWiresFigure,
  AnswerOnceFigure,
  // What is a trajectory model
  AskTheRunFigure,
  QuestionPickerFigure,
};
