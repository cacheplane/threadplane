import { activityProgress } from './tool-outcome';
import type {
  ToolActivityInfo,
  ToolActivityPhase,
} from './chat-tool-activity.component';

/** Readonly presentation evidence; literal results never establish state. */
export function activitySummary(
  activities: readonly ToolActivityInfo[],
  caption?: string,
  captionKind: 'label' | 'override' = 'label'
): {
  readonly label: string;
  readonly cue: string;
  readonly active: boolean;
  readonly phase: ToolActivityPhase;
  readonly status: string;
} {
  const has = (phase: string) =>
    activities.some((item) => item.phase === phase);
  const active = has('running');
  const phase = has('error')
    ? 'error'
    : active
    ? 'running'
    : has('waiting')
    ? 'waiting'
    : has('pending')
    ? 'pending'
    : has('stopped')
    ? 'stopped'
    : activities.length && activities.every((item) => item.phase === 'complete')
    ? 'complete'
    : 'unknown';
  const settled = !has('running') && !has('waiting') && !has('pending');
  const tools = `${activities.length} ${activities.length === 1 ? 'tool' : 'tools'}`;
  const failures = `${activities.filter((item) => item.phase === 'error').length} failed`;
  const automatic = active
    ? activities
        .find((item) => item.phase === 'running' && item.label?.trim())
        ?.label?.trim() ?? 'Running tools…'
    : phase === 'complete'
    ? `Used ${tools}`
    : phase === 'error'
    ? settled
      ? `Used ${tools} · ${failures}`
      : 'Tool activity failed'
    : phase === 'waiting'
    ? 'Tool activity paused'
    : phase === 'pending'
    ? 'Waiting to run tools'
    : phase === 'stopped'
    ? 'Tool activity stopped'
    : 'Tool status unavailable';
  const label = caption ?? automatic;
  // A direct label names the group. An app's groupSummary replaces the automatic wording.
  const named = captionKind === 'label' && caption !== undefined;
  const cue = [
    named && phase === 'complete' ? tools : '',
    named && phase === 'running' && automatic !== caption ? automatic : '',
    has('error') && active ? 'Failed' : phase === 'error' && caption !== undefined ? failures : '',
    has('waiting') && (active || phase !== 'waiting' || caption !== undefined)
      ? 'Paused'
      : '',
    has('stopped') && (active || phase !== 'stopped' || caption !== undefined)
      ? 'Stopped'
      : '',
    phase === 'pending' && caption !== undefined ? 'Pending' : '',
    phase === 'unknown' && caption !== undefined ? 'Status unavailable' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    label,
    cue,
    active,
    phase,
    status: `${label}. ${activityProgress(activities)}.`,
  };
}

/** Expanded heading while work runs: "Working · 1 of 3 done". Finished means complete, failed or stopped. */
export function workingLabel(activities: readonly ToolActivityInfo[]): string {
  const done = activities.filter(
    (item) => item.phase === 'complete' || item.phase === 'error' || item.phase === 'stopped'
  ).length;
  return `Working · ${done} of ${activities.length} done`;
}

/** Elapsed time as "45s" or "1m 05s". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

/**
 * Heading for one tool row: the app's label, else the tool name read as words
 * (`search_documents` → "Search documents"), else a generic fallback. The
 * technical name itself stays in Details.
 */
export function toolActivityHeading(activity: {
  readonly name?: string;
  readonly label?: string;
}): string {
  return (
    activity.label?.trim() ||
    humanizeToolName(activity.name ?? '') ||
    'Tool activity'
  );
}

/** `search_documents`, `searchDocuments` and `search-documents` all read "Search documents"; acronyms keep their case. */
export function humanizeToolName(name: string): string {
  const text = name
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) =>
      word.length > 1 && /^[\p{Lu}\p{N}]+$/u.test(word) ? word : word.toLowerCase()
    )
    .join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
