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
