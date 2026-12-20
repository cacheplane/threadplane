import type { ComponentType } from 'react';

/**
 * MDX components only blog posts get. `MdxRenderer` merges these over the
 * docs set when it renders with `variant="blog"`, so docs pages never see
 * them and an override here (such as `pre`) never changes a docs page.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const blogMdxComponents: Record<string, ComponentType<any>> = {};
