import type { ComponentType } from 'react';
import {
  BarChart3,
  History,
  ListChecks,
  BookOpen,
  Braces,
  Building2,
  Compass,
  LayoutGrid,
  Lightbulb,
  Map as MapIcon,
  MessageSquare,
  Newspaper,
  Play,
  Rocket,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { LibraryId } from '../../lib/docs-config';
import { AngularMark, ReactMark } from '../ui/FrameworkMarks';
import { DEMOS, demoCtaSuffix } from '../../lib/demos';

export type NavIcon = ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;

export interface NavItem {
  readonly frameworkEntry?: boolean;
  readonly reactHref?: string;
  readonly label: string;
  /** One whole literal — never assembled from interpolated fragments, so the
   *  rendered-copy scan in lib/public-copy.spec.ts can see all of it. */
  readonly description: string;
  readonly href: string;
  readonly external?: true;
  /** Renders the library's own mark instead of `icon`. */
  readonly library?: LibraryId;
  readonly icon?: NavIcon;
  /** Analytics suffix. Prefixed with `nav_` or `mobile_nav_` at the call site. */
  readonly ctaId: string;
}

export interface NavColumn {
  readonly heading?: string;
  readonly items: readonly NavItem[];
}

/** Destination of the header's "Talk to Us" button, shared with the docs phone menu. */
export const TALK_TO_US_HREF = '/contact';

export interface NavPanel {
  readonly columns: readonly NavColumn[];
  readonly footer?: NavItem & { readonly lead: string };
}

export type NavTrigger =
  | { readonly kind: 'link'; readonly id: string; readonly label: string; readonly href: string; readonly ctaId: string }
  | { readonly kind: 'panel'; readonly id: string; readonly label: string; readonly panel: NavPanel };

const LIBRARIES: NavPanel = {
  columns: [
    {
      items: [
        {
          label: 'LangGraph',
          description: 'LangGraph and LangChain agents',
          href: '/langgraph',
          library: 'langgraph',
          ctaId: 'libraries_langgraph',
        },
        {
          label: 'AG-UI',
          description: 'The AG-UI protocol — CrewAI, Mastra, MAF',
          href: '/ag-ui',
          library: 'ag-ui',
          ctaId: 'libraries_ag_ui',
        },
        {
          label: 'Chat and conversations',
          description: 'Chat, timeline, and thread primitives',
          href: '/chat',
          library: 'chat',
          ctaId: 'libraries_chat',
        },
        {
          label: 'Generative UI',
          description: 'Render forms and dashboards',
          href: '/render',
          library: 'render',
          ctaId: 'libraries_render',
        },
        {
          label: 'Human approvals',
          description: 'Review and resume agent actions',
          href: '/human-in-the-loop',
          icon: ListChecks,
          ctaId: 'libraries_approvals',
        },
        {
          label: 'Durable threads',
          description: 'Return to saved work',
          href: '/durable-threads',
          icon: History,
          ctaId: 'libraries_threads',
        },
        {
          label: 'Angular',
          description: 'Use signals and dependency injection',
          href: '/angular',
          icon: AngularMark,
          ctaId: 'libraries_angular',
        },
        {
          label: 'React',
          description: 'Observe an app-owned session',
          href: '/react',
          icon: ReactMark,
          ctaId: 'libraries_react',
        },
      ],
    },
  ],
  footer: {
    lead: 'Not sure which one?',
    label: 'Choosing an adapter',
    description: 'Choose how your agents connect',
    href: '/docs/choosing-an-adapter',
    icon: Compass,
    ctaId: 'libraries_choosing_an_adapter',
  },
};

const DOCS: NavPanel = {
  columns: [
    {
      heading: 'Start here',
      items: [
        {
          label: 'Documentation',
          description: 'Every library, one shell',
          href: '/docs',
          icon: BookOpen,
          ctaId: 'docs_documentation',
        },
        {
          label: 'Getting started',
          frameworkEntry: true,
          description: 'An agent on screen in ten minutes',
          href: '/docs/angular/getting-started/quickstart',
          icon: Rocket,
          ctaId: 'docs_quick_start',
        },
        {
          label: 'Choosing an adapter',
          description: 'Choose how your agents connect',
          href: '/docs/choosing-an-adapter',
          icon: Compass,
          ctaId: 'docs_choosing_an_adapter',
        },
        {
          label: 'Component galleries',
          description: 'Explore live components for your framework',
          href: '/docs/galleries',
          icon: LayoutGrid,
          ctaId: 'docs_component_galleries',
        },
      ],
    },
    {
      heading: 'Go deeper',
      items: [
        {
          label: 'Guides',
          description: 'Streaming, persistence, interrupts, memory',
          href: '/docs/angular/langgraph/guides/streaming',
          icon: MapIcon,
          reactHref: '/docs/react/langgraph/guides/streaming',
          ctaId: 'docs_guides',
        },
        {
          label: 'Concepts',
          description: 'The session contract and agent state',
          href: '/docs/angular/langgraph/concepts/agent-contract',
          icon: Lightbulb,
          reactHref: '/docs/react/langgraph/concepts/agent-contract',
          ctaId: 'docs_concepts',
        },
        {
          label: 'API reference',
          description: 'Angular, React, and shared TypeScript APIs',
          href: '/docs/api',
          icon: Braces,
          ctaId: 'docs_api_reference',
        },
      ],
    },
  ],
};

const DEMO_PANEL: NavPanel = {
  columns: [{
    // Keep destinations shared with the footer and mobile navigation.
    items: DEMOS.map((demo) => ({
      label: demo.label,
      description: demo.key === 'langgraph' ? 'Explore a LangGraph agent in action' : 'Explore an agent over the AG-UI protocol',
      href: demo.href,
      external: true as const,
      icon: Play,
      ctaId: `demos_${demoCtaSuffix(demo.key)}`,
    })),
  }],
};

const SOLUTIONS: NavPanel = {
  columns: [
    {
      heading: 'Use cases',
      items: [
        {
          label: 'Customer support',
          description: 'Deflection with a human in the loop',
          href: '/solutions/customer-support',
          icon: MessageSquare,
          ctaId: 'solutions_customer_support',
        },
        {
          label: 'Analytics',
          description: 'Conversational data exploration',
          href: '/solutions/analytics',
          icon: BarChart3,
          ctaId: 'solutions_analytics',
        },
        {
          label: 'Compliance',
          description: 'Auditable, approval-gated agents',
          href: '/solutions/compliance',
          icon: ShieldCheck,
          ctaId: 'solutions_compliance',
        },
      ],
    },
    {
      heading: 'Company',
      items: [
        {
          label: 'Pilot to Prod',
          description: 'How a pilot becomes a shipped surface',
          href: '/pilot-to-prod',
          icon: Building2,
          ctaId: 'solutions_pilot_to_prod',
        },
        {
          label: 'Blog',
          description: 'Engineering notes and release write-ups',
          href: '/blog',
          icon: Newspaper,
          ctaId: 'solutions_blog',
        },
        {
          label: 'About',
          description: 'Who is behind Threadplane',
          href: '/about',
          icon: Users,
          ctaId: 'solutions_about',
        },
      ],
    },
  ],
};

export const NAV_TRIGGERS: readonly NavTrigger[] = [
  { kind: 'panel', id: 'libraries', label: 'Libraries', panel: LIBRARIES },
  { kind: 'panel', id: 'docs', label: 'Docs', panel: DOCS },
  { kind: 'panel', id: 'demos', label: 'Demos', panel: DEMO_PANEL },
  { kind: 'panel', id: 'solutions', label: 'Solutions', panel: SOLUTIONS },
  { kind: 'link', id: 'pricing', label: 'Pricing', href: '/pricing', ctaId: 'pricing' },
];

/** Every destination in the nav, flattened — for tests and for analytics audits. */
export function navItems(): readonly NavItem[] {
  return NAV_TRIGGERS.flatMap((trigger) => {
    if (trigger.kind === 'link') {
      return [
        {
          label: trigger.label,
          description: trigger.label,
          href: trigger.href,
          ctaId: trigger.ctaId,
        } satisfies NavItem,
      ];
    }
    const items = trigger.panel.columns.flatMap((column) => column.items);
    return trigger.panel.footer ? [...items, trigger.panel.footer] : items;
  });
}
