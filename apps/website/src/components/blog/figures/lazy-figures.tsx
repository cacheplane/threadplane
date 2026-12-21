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
