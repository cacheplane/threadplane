import { z } from 'zod';
import { WEB_VITAL_PROPERTIES } from './telemetry-contract.js';
import { trafficModes } from './traffic.js';

const slug = z.string().regex(/^[a-z0-9-]+$/, 'slug must be lowercase kebab-case');

export const DashboardLocal = z.object({
  slug,
  posthog_id: z.number().nullable(),
  name: z.string().min(1),
  description: z.string(),
  tags: z.array(z.string()).default([]),
  tiles: z.array(z.object({ insight: z.string() })),
});
export type DashboardLocal = z.infer<typeof DashboardLocal>;

export const InsightLocal = z
  .object({
    slug,
    posthog_id: z.number().nullable(),
    kind: z.enum(['trends', 'funnel', 'retention']),
    name: z.string().min(1),
    description: z.string().optional(),
    // trends-specific
    automation_percentage: z.boolean().optional(),
    events: z
      .array(
        z.object({
          event: z.string(),
          traffic: z.enum(trafficModes).optional(),
          name: z.string().optional(),
          math: z.enum(['total', 'dau', 'unique_session', 'p75']).optional(),
          math_property: z.enum(WEB_VITAL_PROPERTIES).optional(),
          properties: z
            .array(
              z.object({
                key: z.string(),
                value: z.union([z.string(), z.number(), z.boolean()]).optional(),
                operator: z.enum(['exact', 'is_not', 'icontains', 'is_set', 'is_not_set']).default('exact'),
              }).refine((property) => ['is_set', 'is_not_set'].includes(property.operator) || property.value !== undefined, 'comparison filters require a value'),
            )
            .optional(),
        }).refine(
          series => series.math === 'p75'
            ? series.event === '$web_vitals' && series.math_property !== undefined
            : series.math_property === undefined,
          { message: 'math_property requires a p75 Web Vitals measurement', path: ['math_property'] },
        ),
      )
      .optional(),
    breakdown: z.string().optional(),
    breakdown_limit: z.number().int().positive().optional(),
    interval: z.enum(['minute', 'hour', 'day', 'week', 'month']).default('day'),
    // funnel-specific
    window_minutes: z.number().int().positive().optional(),
    steps: z
      .array(z.object({ event: z.string(), name: z.string().optional() }))
      .optional(),
    date_from: z.string().default('-30d'),
  })
  .refine((v) => !v.automation_percentage || (
    v.kind === 'trends' && v.events?.length === 2 &&
    v.events.every(e => e.event === '$pageview' && (!e.math || e.math === 'total')) &&
    v.events[0].traffic === 'suspected' && v.events[1].traffic === 'raw'
  ), { message: 'automation percentage needs suspected and raw pageview totals, in order' })
  .refine((v) => (v.kind === 'funnel' ? Array.isArray(v.steps) && v.steps.length > 0 : true), {
    message: 'funnel insights require non-empty steps',
    path: ['steps'],
  });
export type InsightLocal = z.infer<typeof InsightLocal>;

export const CohortLocal = z.object({
  slug,
  posthog_id: z.number().nullable(),
  name: z.string().min(1),
  description: z.string(),
  query: z.unknown(),
});
export type CohortLocal = z.infer<typeof CohortLocal>;
