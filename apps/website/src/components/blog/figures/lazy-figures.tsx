'use client';
import dynamic from 'next/dynamic';

/*
 * Client figures, loaded on demand.
 *
 * `MdxRenderer` imports the blog's component map on every docs page and post,
 * and Next puts every client component reachable from a route into that
 * route's entry chunk, so a static import ships every figure to every page. A
 * `dynamic()` import made from a client module is different: it becomes its
 * own chunk, fetched only by a page that renders the figure. Server rendering
 * stays on, so the HTML and the no-JavaScript reading are unchanged.
 *
 * Each post's figures are imported from that post's folder index, so the post
 * loads them as one chunk; importing each file separately would copy their
 * shared code (Figure, the scenario) into every chunk. Register the exports in
 * `blog-mdx-components.tsx` or `lead-figures.tsx`.
 */
export const CodeResult = dynamic(() => import('./CodeResult').then((m) => m.CodeResult));

// Traces vs raw message history
const traces = () => import('./traces');
export const RecordsFigure = dynamic(() => traces().then((m) => m.RecordsFigure));
export const PickerFigure = dynamic(() => traces().then((m) => m.PickerFigure));
export const RetryTraceFigure = dynamic(() => traces().then((m) => m.RetryTraceFigure));
export const ServerCallFigure = dynamic(() => traces().then((m) => m.ServerCallFigure));
export const TwoDevicesFigure = dynamic(() => traces().then((m) => m.TwoDevicesFigure));

// Threadplane 0.4.0 release post
const release = () => import('./release-0-4-0');
export const NumberToChartFigure = dynamic(() => release().then((m) => m.NumberToChartFigure));
export const ApprovalRaceFigure = dynamic(() => release().then((m) => m.ApprovalRaceFigure));

// Batch 1 (Approvals): when-should-an-agent-ask-a-human
const askAHuman = () => import('./ask-a-human');
export const ThreeQuestionsFigure = dynamic(() => askAHuman().then((m) => m.ThreeQuestionsFigure));
export const CleanupReplayFigure = dynamic(() => askAHuman().then((m) => m.CleanupReplayFigure));
export const PauseCodeFigure = dynamic(() => askAHuman().then((m) => m.PauseCodeFigure));

// Batch 1 (Approvals): react-ag-ui-approvals
const reactApprovals = () => import('./react-approvals');
export const StaleCardFigure = dynamic(() => reactApprovals().then((m) => m.StaleCardFigure));
export const RefundPathsFigure = dynamic(() => reactApprovals().then((m) => m.RefundPathsFigure));
export const UncertainOutcomeFigure = dynamic(() => reactApprovals().then((m) => m.UncertainOutcomeFigure));

// Batch 1 (Approvals): agent-ui-beyond-chat
const beyondChat = () => import('./beyond-chat');
export const DashboardUpdateFigure = dynamic(() => beyondChat().then((m) => m.DashboardUpdateFigure));
export const ActionSurfaceFigure = dynamic(() => beyondChat().then((m) => m.ActionSurfaceFigure));

// Batch 2 (Runtimes): we measured the runtime swap; what changes when the
// runtime changes; why do agent UI libraries require a runtime
const runtimeSwap = () => import('./runtime-swap');
export const PauseReplayFigure = dynamic(() => runtimeSwap().then((m) => m.PauseReplayFigure));
const runtimeChanges = () => import('./runtime-changes');
export const SessionSwapFigure = dynamic(() => runtimeChanges().then((m) => m.SessionSwapFigure));
export const PauseTransportFigure = dynamic(() => runtimeChanges().then((m) => m.PauseTransportFigure));
const runtimeRequired = () => import('./runtime-required');
export const CredentialHopFigure = dynamic(() => runtimeRequired().then((m) => m.CredentialHopFigure));

// Batch 3 (Tutorials)
const strandsTutorial = () => import('./strands-tutorial');
export const StrandsStreamFigure = dynamic(() => strandsTutorial().then((m) => m.StrandsStreamFigure));
const agUiTutorial = () => import('./ag-ui-tutorial');
export const ReadingListRunsFigure = dynamic(() => agUiTutorial().then((m) => m.ReadingListRunsFigure));
export const ReadingListToolsFigure = dynamic(() => agUiTutorial().then((m) => m.ReadingListToolsFigure));
const langGraphTutorial = () => import('./langgraph-tutorial');
export const ThreadUrlFigure = dynamic(() => langGraphTutorial().then((m) => m.ThreadUrlFigure));

// Batch 4 (Concepts): the four concept posts, one chunk per post.
const threadplane = () => import('./threadplane');
export const OwnershipFigure = dynamic(() => threadplane().then((m) => m.OwnershipFigure));
export const ContractFigure = dynamic(() => threadplane().then((m) => m.ContractFigure));
const durable = () => import('./durable');
export const DropFigure = dynamic(() => durable().then((m) => m.DropFigure));
const twoFrontends = () => import('./two-frontends');
export const TwoScreensFigure = dynamic(() => twoFrontends().then((m) => m.TwoScreensFigure));
const reactLangGraph = () => import('./react-langgraph');
export const ObserverFigure = dynamic(() => reactLangGraph().then((m) => m.ObserverFigure));

// Batch 5: Contracts and APIs
// json-render vs A2UI
const jsonRenderA2uiFigures = () => import('./json-render-a2ui');
export const SameCardFigure = dynamic(() => jsonRenderA2uiFigures().then((m) => m.SameCardFigure));
export const PressFigure = dynamic(() => jsonRenderA2uiFigures().then((m) => m.PressFigure));
// What injectAgent() returns
const injectAgentFigures = () => import('./inject-agent');
export const AgentTurnFigure = dynamic(() => injectAgentFigures().then((m) => m.AgentTurnFigure));
export const ThreadSwitchFigure = dynamic(() => injectAgentFigures().then((m) => m.ThreadSwitchFigure));
// AG-UI vs WebMCP
const doorsFigures = () => import('./ag-ui-webmcp');
export const DoorsFigure = dynamic(() => doorsFigures().then((m) => m.DoorsFigure));

// ── Batch 6: production and testing posts ──
// What is the best storage strategy for reinforcement learning?
const rlStorage = () => import('./rl-storage');
export const RewardClockFigure = dynamic(() => rlStorage().then((m) => m.RewardClockFigure));
export const DenominatorFigure = dynamic(() => rlStorage().then((m) => m.DenominatorFigure));
// Agentic UI in Angular: production patterns after the demo
const production = () => import('./production');
export const RunStateFigure = dynamic(() => production().then((m) => m.RunStateFigure));
export const FailureFigure = dynamic(() => production().then((m) => m.FailureFigure));
// LangGraph subgraphs: when to split a graph and when not to
const subgraphs = () => import('./subgraphs');
export const SubgraphStreamFigure = dynamic(() => subgraphs().then((m) => m.SubgraphStreamFigure));
export const AttributionFigure = dynamic(() => subgraphs().then((m) => m.AttributionFigure));
// What fixture replay can't catch
const fixtureReplay = () => import('./fixture-replay');
export const FixtureOrderFigure = dynamic(() => fixtureReplay().then((m) => m.FixtureOrderFigure));
export const MidStreamFigure = dynamic(() => fixtureReplay().then((m) => m.MidStreamFigure));
// Debugging an Angular agent UI with AG-UI DevTools
const devtools = () => import('./devtools');
export const EndpointFigure = dynamic(() => devtools().then((m) => m.EndpointFigure));

// Batch 7 (Releases and trust): the 0.1.0 and 0.3.0 release posts, and the HVTrust post
const release010 = () => import('./release-0-1-0');
export const OneContractFigure = dynamic(() => release010().then((m) => m.OneContractFigure));
export const FailureKindsFigure = dynamic(() => release010().then((m) => m.FailureKindsFigure));
const release030 = () => import('./release-0-3-0');
export const RunEndingsFigure = dynamic(() => release030().then((m) => m.RunEndingsFigure));
const hvtrust = () => import('./hvtrust');
export const SignalPointsFigure = dynamic(() => hvtrust().then((m) => m.SignalPointsFigure));

// Batch 8 (Foundations): the four 2026-05 and 2026-06 tutorials
const langgraphStreaming = () => import('./langgraph-streaming');
export const LangGraphStreamFigure = dynamic(() => langgraphStreaming().then((m) => m.LangGraphStreamFigure));
export const BufferedProxyFigure = dynamic(() => langgraphStreaming().then((m) => m.BufferedProxyFigure));
const agUiFullstack = () => import('./ag-ui-fullstack');
export const RoundTripFigure = dynamic(() => agUiFullstack().then((m) => m.RoundTripFigure));
export const ServerMistakesFigure = dynamic(() => agUiFullstack().then((m) => m.ServerMistakesFigure));
const langgraphApprovals = () => import('./langgraph-approvals');
export const RefundPlacementFigure = dynamic(() => langgraphApprovals().then((m) => m.RefundPlacementFigure));
export const ReturnFigure = dynamic(() => langgraphApprovals().then((m) => m.ReturnFigure));
const agUiApprovals = () => import('./ag-ui-approvals');
export const TwoWiresFigure = dynamic(() => agUiApprovals().then((m) => m.TwoWiresFigure));
export const AnswerOnceFigure = dynamic(() => agUiApprovals().then((m) => m.AnswerOnceFigure));

// What is a trajectory model
const trajectoryModel = () => import('./trajectory-model');
export const AskTheRunFigure = dynamic(() => trajectoryModel().then((m) => m.AskTheRunFigure));
export const QuestionPickerFigure = dynamic(() => trajectoryModel().then((m) => m.QuestionPickerFigure));
