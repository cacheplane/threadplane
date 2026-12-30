import type { RenderSpecData } from '@threadplane/react/render';
import {
  deployment,
  draft,
  latency,
  profile,
  queue,
  reviews,
  usage,
} from '../public/quickstart/render/examples';

export interface Selection {
  framework: 'angular' | 'react';
  guide: string;
  variant: string;
}

export function guideSpec({
  guide,
  framework,
  variant,
}: Selection): RenderSpecData | null {
  switch (guide) {
    case 'element-rendering':
      return deployment;
    case 'computed-functions':
      return usage;
    case 'state-store':
      return profile;
    case 'repeat-loops':
      return queue(framework);
    case 'events':
      return draft(variant === 'publish' ? 'publish' : 'save');
    case 'lifecycle':
      return variant === 'hide' ? null : latency;
    default:
      return null;
  }
}

export function guideState(variant: string) {
  return {
    user: { name: variant === 'sam' ? 'Sam' : 'Alice' },
    showDetail: variant === 'detail',
    builds: variant === 'zero' ? 0 : variant === 'twelve' ? 12 : 7,
    reviews: reviews.slice(
      0,
      variant === 'empty' ? 0 : variant === 'three' ? 3 : 2
    ),
  };
}

export function guideStatePaths(variant: string) {
  const state = guideState(variant);
  switch (variant) {
    case 'alice':
    case 'sam':
      return { '/user/name': state.user.name };
    case 'detail':
    case 'summary':
      return { '/showDetail': state.showDetail };
    case 'seven':
    case 'zero':
    case 'twelve':
      return { '/builds': state.builds };
    case 'two':
    case 'three':
    case 'empty':
      return { '/reviews': state.reviews };
    default:
      return {};
  }
}

export interface ViewProps {
  spec: RenderSpecData | null;
  variant: string;
  report: (value: string) => void;
  onMount?: () => void;
}
