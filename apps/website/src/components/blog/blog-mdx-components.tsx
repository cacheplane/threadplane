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
// Batch 7 (Releases and trust): client figures, loaded on demand
import {
  FailureKindsFigure,
  OneContractFigure,
  RunEndingsFigure,
  SignalPointsFigure,
} from './figures/lazy-figures';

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
  // Batch 7 (Releases and trust)
  OneContractFigure,
  FailureKindsFigure,
  RunEndingsFigure,
  ActivitySlotFigure,
  SignalPointsFigure,
  SignalSourcesFigure,
};
