import { createHash } from 'node:crypto';
import { catalog } from './catalog.generated.js';
import { configuration, select, type AnswerUiOptions, type AnswerUiPreparation } from './selection.js';
import { planExtension, selectionSchema } from './schema.js';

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
      const fragments: string[] = catalog.groups.filter(g => capabilities.includes(g.id)).map(g => g.text);
      if (intent) fragments.push('Possible user needs (verify against the latest request) — ' + JSON.stringify(intent));
      const instructions = [catalog.core, ...fragments].join('\n\n');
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
