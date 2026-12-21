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

// Batch 2 (Runtimes): we measured the runtime swap; what changes when the
// runtime changes; why do agent UI libraries require a runtime
const runtimeSwap = () => import('./runtime-swap');
export const PauseReplayFigure = dynamic(() => runtimeSwap().then((m) => m.PauseReplayFigure));
const runtimeChanges = () => import('./runtime-changes');
export const SessionSwapFigure = dynamic(() => runtimeChanges().then((m) => m.SessionSwapFigure));
export const PauseTransportFigure = dynamic(() => runtimeChanges().then((m) => m.PauseTransportFigure));
const runtimeRequired = () => import('./runtime-required');
export const CredentialHopFigure = dynamic(() => runtimeRequired().then((m) => m.CredentialHopFigure));
