import { capabilityCatalog } from '../server/capabilities';
import { signatures } from '../server/contract';
import type { AnswerUiCapability } from '../src/settings';
import type { ReplyReport } from './describe.mts';

// Match complete component declarations. Group guidance can mention core tags
// such as code or player, and the color group has no components of its own.
const groups = capabilityCatalog.groups.map(({ name, agentText, text }) => ({
  name,
  tags: Object.entries(signatures)
    .filter(([, signature]) => (agentText ?? text).includes(signature) && !capabilityCatalog.core.includes(signature))
    .map(([tag]) => tag),
})).filter(group => group.tags.length);

export const observableGroups: ReadonlySet<string> = new Set(groups.map(group => group.name));

/** Specialist components present in the initial frames, regardless of which groups were offered. */
export function renderedGroups(report: ReplyReport): AnswerUiCapability[] {
  if (report.error || report.messageFailure) return [];
  const rendered = new Set<string>();
  for (const block of report.blocks) {
    if (block.failure) continue;
    for (const [part, count] of Object.entries(block.parts)) {
      // The renderer qualifies some tags by kind, e.g. distribution:histogram.
      if (count > 0) rendered.add(part.split(':', 1)[0]);
    }
  }
  return groups.filter(group => group.tags.some(tag => rendered.has(tag))).map(group => group.name);
}
