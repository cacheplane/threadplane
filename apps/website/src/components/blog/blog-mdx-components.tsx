import type { ComponentProps, ComponentType } from 'react';
import { Pre } from '../docs/mdx/CodeBlock';
import { BeforeAfter } from './figures/BeforeAfter';
import { Figure } from './figures/Figure';
import { TrialGrid } from './figures/TrialGrid';
import { PromptTrialsFigure } from './figures/traces/PromptTrialsFigure';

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
};
