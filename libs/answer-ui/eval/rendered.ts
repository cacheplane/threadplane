import { answerUiLimits } from '@threadplane/content/messages';
import type { capabilityCatalog } from '../server/capabilities';
import { refuseRegion } from '../src/block-lines';
import { compileAnswerUi } from '../src/compiler-api';
import { renderedControls } from '../src/rendered-controls';
import { createRuntime } from '../src/runtime';
import type { AnswerUiControlKind, AnswerUiSelection } from '../src/settings';
import { readReply } from './reply';

/** A mode can depend on controls even without follow-up rules. */
export function needsControls(catalog?: typeof capabilityCatalog) {
  return !!(catalog?.followUp?.renderedRules?.length || catalog?.modes.some(m => m.withoutControls || m.renderedText));
}

/** Reproduce an untouched, completed answer in the existing isolated guest.
 * Never treat edits from scoring, or text in a code sample, as a user action. */
export async function replyInspector(withControls: boolean) {
  const engine = withControls ? await createRuntime() : undefined;
  return (content: string): AnswerUiSelection => {
    if (content.length > answerUiLimits().messageUnits) return {};
    const controls = new Set<AnswerUiControlKind>();
    let previousBlock = false;
    for (const part of readReply(content).parts) {
      if (part.type !== 'answer-ui' || part.reason) continue;
      previousBlock = true;
      if (!engine) break;
      const guest = engine.open();
      try {
        refuseRegion(part.source);
        let frame;
        for (const p of compileAnswerUi(':::jsx\n' + part.source + '\n:::')) frame = guest.install(p);
        if (frame) for (const kind of renderedControls(frame)) controls.add(kind);
      } catch {
        // A failed block cannot provide controls. Siblings can still run.
      } finally {
        guest.dispose();
      }
    }
    if (!controls.size) return { previousBlock };
    return {
      previousBlock, previousMessage: 'eval',
      rendered: { message: 'eval', controls: [...controls], changed: false },
    };
  };
}
