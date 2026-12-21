'use client';
import dynamic from 'next/dynamic';

/*
 * Client figures, each loaded on demand.
 *
 * `MdxRenderer` imports the blog's component map on every docs page and post,
 * and Next puts every client component reachable from a route into that
 * route's entry chunk, so a static import ships every figure to every page. A
 * `dynamic()` import made from a client module is different: it becomes its
 * own chunk, fetched only by a page that renders the figure. Server rendering
 * stays on, so the HTML and the no-JavaScript reading are unchanged.
 *
 * Add a post's client figures here, and register the export in
 * `blog-mdx-components.tsx` or `lead-figures.tsx`.
 */
export const CodeResult = dynamic(() => import('./CodeResult').then((m) => m.CodeResult));

// Traces vs raw message history
export const RecordsFigure = dynamic(() => import('./traces/RecordsFigure').then((m) => m.RecordsFigure));
export const PickerFigure = dynamic(() => import('./traces/PickerFigure').then((m) => m.PickerFigure));
export const RetryTraceFigure = dynamic(() =>
  import('./traces/RetryTraceFigure').then((m) => m.RetryTraceFigure),
);
export const ServerCallFigure = dynamic(() =>
  import('./traces/ServerCallFigure').then((m) => m.ServerCallFigure),
);
export const TwoDevicesFigure = dynamic(() =>
  import('./traces/TwoDevicesFigure').then((m) => m.TwoDevicesFigure),
);

// Threadplane 0.4.0 release post
export const NumberToChartFigure = dynamic(() =>
  import('./release-0-4-0/NumberToChartFigure').then((m) => m.NumberToChartFigure),
);
export const ApprovalRaceFigure = dynamic(() =>
  import('./release-0-4-0/ApprovalRaceFigure').then((m) => m.ApprovalRaceFigure),
);
