import type { ComponentProps, ComponentType } from 'react';
import { Pre } from '../docs/mdx/CodeBlock';
import { BeforeAfter } from './figures/BeforeAfter';
import { CodeResult } from './figures/CodeResult';
import { Figure } from './figures/Figure';
import { TrialGrid } from './figures/TrialGrid';
import { RetryTraceFigure } from './figures/traces/RetryTraceFigure';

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
};
