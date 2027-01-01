import { createHash } from 'node:crypto';
import { catalog } from './catalog.generated.js';
import { configuration, select, type AnswerUiCapability, type AnswerUiIntent, type AnswerUiOptions, type AnswerUiPreparation } from './selection.js';
import { planExtension, selectionSchema } from './schema.js';

/** Compose from validated selections in catalog order. Only local cues belong here. */
export function composeInstructions(
  capabilities: readonly AnswerUiCapability[],
  intent: AnswerUiIntent | undefined,
  format: string = catalog.controls.format
) {
  const fragments = catalog.groups.filter(g => capabilities.includes(g.id)).map(g => g.text);
  const parts = [catalog.core, format + ' ' + catalog.controls.limits, ...fragments];
  if (intent) parts.push('Possible user needs (verify against the latest request) — ' + JSON.stringify(intent));
  return parts.join('\n\n');
}

/** Local, stateless preparation for an existing answer call. */
export function createAnswerUi(options: AnswerUiOptions = {}) {
  const { digest, ...payload } = catalog;
  if (payload.version !== 1 || payload.fence !== 'answer-ui-v1' || payload.compiler !== 'threadplane-jsx-1'
      || createHash('sha256').update(JSON.stringify(payload)).digest('hex') !== digest) {
    throw new Error('Incompatible Answer UI catalog. Expected version 1.');
  }
  const cfg = configuration(options);
  return Object.freeze({
    selectionSchema: selectionSchema(cfg),
    extendPlan: planExtension(cfg),
    prepare(input: AnswerUiPreparation = {}) {
      const { capabilities, intent, source, rejections } = select(cfg, input);
      const instructions = composeInstructions(capabilities, intent);
      const diagnostics = Object.freeze({
        catalogVersion: catalog.version, digest: String(digest), source, capabilities,
        rejections, instructionBytes: Buffer.byteLength(instructions), selectionCalls: 0,
      });
      return Object.freeze({ instructions, capabilities, intent, diagnostics });
    },
  });
}

export type AnswerUi = ReturnType<typeof createAnswerUi>;
export type PreparedAnswerUi = ReturnType<AnswerUi['prepare']>;
