import { createCompiler as internal } from './compiler';
import { createMarkdown } from '@threadplane/content/markdown';
import { answerUiLimits } from '@threadplane/content/messages';
import { answerUiBlocks } from '@threadplane/content/message-parts';
import { publicProgram } from './protocol';
import { createBlockLines } from './block-lines';
import { messageProfile, profile } from '../server/profile';
import type { Program, Compiler } from './language.js';
export type { Program, Compiler, EarlyControl } from './language.js';
export {
  applyCorrection,
  checkMessage,
  correctionRequest,
  type BlockDiagnostic,
  type CorrectionRequest,
  type GuestEngine,
  type MessageCheck,
} from './correction.js';

/**
 * The system instructions for a model that answers with one Markdown message
 * holding interactive blocks. The same text as `answer-ui instructions
 * --message`.
 */
export function messageInstructions(): string {
  return messageProfile;
}

/**
 * The system instructions for a model that answers with one plain JSX file.
 * The same text as `answer-ui instructions`.
 */
export function instructions(): string {
  return profile;
}

/** Compile one region incrementally with the restricted language and dependency tracking. */
export function createCompiler(
  publish: (program: Program, sourceEnd: number) => void
): Compiler {
  return internal(
    (program, end) => {
      publish(publicProgram(program), end);
    },
    'live',
    'expanded',
    answerUiLimits().messageUnits
  );
}

/** Compile a complete source region, rejecting invalid or truncated input. */
export function compileAnswerUi(source: string): Program[] {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p));
  compiler.push(source);
  compiler.finish();
  return programs;
}

/** Compile the designated blocks of one Markdown message. Revisions remain
 * provisional until finish succeeds. A server never calls finish for a
 * cancelled run. This is the strict server check: a message over the size
 * limit, with more blocks than the limit or with an unclosed block is rejected
 * whole. */
export function createMessageCompiler(
  publish?: (index: number, program: Program) => void,
  options: { onlyIndex?: number } = {}
) {
  const selected = options.onlyIndex;
  const limits = answerUiLimits();
  const markdown = createMarkdown({
    generation: 'message',
    phase: 'streaming',
    content: '',
  });
  const regions: {
    lines: ReturnType<typeof createBlockLines>;
    programs: Program[];
  }[] = [];
  let content = '';
  let ended = false;
  function dispose() {
    ended = true;
    markdown.dispose();
  }
  function update(chunk: string, final: boolean) {
    if (ended) throw Error('Message compiler is closed');
    try {
      content += chunk;
      if (content.length > limits.messageUnits)
        throw Error('Message too large');
      markdown.update({
        generation: 'message',
        phase: final ? 'complete' : 'streaming',
        content,
      });
      const { root, document } = markdown.getSnapshot();
      const blocks = answerUiBlocks(document, root?.children ?? []);
      if (blocks.size > limits.blocks)
        throw Error('Too many interactive regions');
      let found = 0;
      for (const part of blocks.values()) {
        if (selected !== undefined && part.index !== selected) continue;
        if (part.phase === 'incomplete')
          throw Error('Unclosed interactive region');
        const index = part.index;
        let region = regions[found++];
        if (!region) {
          const programs: Program[] = [];
          const compiler = createCompiler((program) => {
            programs.push(program);
            publish?.(index, program);
          });
          region = { lines: createBlockLines(compiler), programs };
          regions.push(region);
        }
        region.lines.update(part.source, part.phase !== 'streaming');
      }
      if (found !== regions.length)
        throw Error('Interactive region disappeared');
    } catch (error) {
      dispose();
      throw error;
    }
  }
  return {
    push(chunk: string) {
      update(chunk, false);
    },
    finish(): Program[][] {
      update('', true);
      dispose();
      return regions.map((region) => region.programs);
    },
    dispose,
  };
}

/** Validate a persisted assistant message. Plain Markdown yields no programs. */
export function compileMessage(content: string): Program[][] {
  const compiler = createMessageCompiler();
  compiler.push(content);
  return compiler.finish();
}
