import { createCompiler as internal } from './compiler';
import { createMarkdown } from '@threadplane/content/markdown';
import { interactiveLimits } from '@threadplane/content/messages';
import { interactiveAnswerBlocks } from '@threadplane/content/message-parts';
import { publicProgram } from './protocol';
import { messageProfile, profile } from '../server/profile';
import type { Program, Compiler } from './language.js';
export type { Program, Compiler, EarlyControl } from './language.js';

/**
 * The system instructions for a model that answers with one Markdown message
 * holding interactive blocks. The same text as `threadplane-ui instructions
 * --message`.
 */
export function messageInstructions(): string {
  return messageProfile;
}

/**
 * The system instructions for a model that answers with one plain JSX file.
 * The same text as `threadplane-ui instructions`.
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
    interactiveLimits().messageUnits
  );
}

/** Compile a complete source region, rejecting invalid or truncated input. */
export function compileAnswer(source: string): Program[] {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p));
  compiler.push(source);
  compiler.finish();
  return programs;
}

/** Compile the designated blocks of one Markdown message. Revisions remain
 * provisional until finish succeeds. Never call finish for a cancelled run.
 * This is the strict server check: a message over the size limit, with more
 * blocks than the limit or with an unclosed block is rejected whole. */
export function createMessageCompiler(
  publish?: (index: number, program: Program) => void,
  options: { onlyIndex?: number } = {}
) {
  const selected = options.onlyIndex;
  const limits = interactiveLimits();
  const markdown = createMarkdown({
    generation: 'message',
    phase: 'streaming',
    content: '',
  });
  const regions: {
    compiler: Compiler;
    source: string;
    closed: boolean;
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
      if (content.length > limits.messageUnits) throw Error('Message too large');
      markdown.update({
        generation: 'message',
        phase: final ? 'complete' : 'streaming',
        content,
      });
      const { root, document } = markdown.getSnapshot();
      const blocks = interactiveAnswerBlocks(document, root?.children ?? []);
      if (blocks.size > limits.blocks) throw Error('Too many interactive regions');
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
          compiler.push(':::jsx\n');
          region = { compiler, source: '', programs, closed: false };
          regions.push(region);
        }
        if (
          !part.source.startsWith(region.source) ||
          (region.closed && region.source !== part.source)
        )
          throw Error('Interactive source changed');
        if (part.source.length > region.source.length) {
          region.compiler.push(part.source.slice(region.source.length));
          region.source = part.source;
        }
        if (part.phase !== 'streaming' && !region.closed) {
          region.compiler.push('\n:::\n');
          region.compiler.finish();
          region.closed = true;
        }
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
