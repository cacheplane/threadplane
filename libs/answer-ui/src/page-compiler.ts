import { parse } from '@babel/parser';
import type { JSXOpeningElement } from '@babel/types';
import type { AuthoredControls } from './rendered-controls.js';
import type { ControlBinding } from './settings.js';
import { createCompiler as internal } from './compiler';
import { createMarkdown } from '@threadplane/content/markdown';
import { answerUiLimits } from '@threadplane/content/messages';
import { answerUiBlocks } from '@threadplane/content/message-parts';
import { publicProgram } from './protocol';
import { createBlockLines } from './block-lines';
import type { Program, Compiler } from './language.js';

// Look at literal attributes in the original JSX, before a guest can derive
// a label or an option from its state. Unresolved syntax stays local. This
// runs only for a completed block on a session that can share controls.
/** @internal */
export function authoredControls(source: string, binding?: ControlBinding): AuthoredControls | undefined {
  const safe = (text: unknown): text is string =>
    typeof text === 'string' && !!text.trim() && text.length <= 160 &&
    !/[\p{Cc}\p{Surrogate}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text);
  const result: AuthoredControls = new Map();
  try {
    // A custom projector can supply a different part than the raw message.
    // Authorize only the original completed fence at this ordinal.
    if (binding) {
      const { content, generation, part } = binding;
      if (content.length > answerUiLimits().messageUnits) return;
      const markdown = createMarkdown({ content, generation, phase: 'complete' });
      try {
        const { document, root } = markdown.getSnapshot();
        const fence = answerUiBlocks(document, root?.children ?? []).get(part.position);
        if (fence?.phase !== 'complete' || fence.index !== part.index || fence.source !== source) return;
      } finally {
        markdown.dispose();
      }
    }
    // Include conditionals and helpers. A hidden text field is still private.
    const pending: unknown[] = [parse(source, { plugins: ['jsx'] }).program];
    while (pending.length) {
      const item = pending.pop();
      if (!item || typeof item !== 'object') continue;
      pending.push(...Object.values(item));
      if (!('type' in item) || item.type !== 'JSXOpeningElement') continue;
      const { name, attributes } = item as JSXOpeningElement;
      if (name.type !== 'JSXIdentifier') return;
      const tag = name.name;
      if (['lineage', 'traces', 'edits', 'regions', 'equation', 'unicode'].includes(tag)) return;
      if (tag !== 'select' && tag !== 'choice' && tag !== 'input') continue;
      const attr = (key: string) => {
        const attribute = attributes.find(a => a.type === 'JSXAttribute' && a.name.name === key);
        if (attribute?.type !== 'JSXAttribute') return;
        const value = attribute.value;
        return value?.type === 'JSXExpressionContainer' ? value.expression : value;
      };
      const label = attr('label');
      if (label?.type !== 'StringLiteral' || !safe(label.value) ||
          result.has(label.value) || result.size >= 24) return;
      if (tag === 'input') {
        const type = attr('type');
        if (type?.type !== 'StringLiteral' || !['range', 'number', 'checkbox'].includes(type.value)) return;
        result.set(label.value, { kind: type.value === 'checkbox' ? 'toggle' : 'number' });
      } else {
        const options = attr('options');
        if (options?.type !== 'ArrayExpression' || !options.elements.length) return;
        const values: string[] = [];
        for (const entry of options.elements) {
          if (entry?.type !== 'StringLiteral' || !safe(entry.value)) return;
          values.push(entry.value);
        }
        if (new Set(values).size !== values.length) return;
        result.set(label.value, { kind: 'choice', options: values });
      }
    }
    return result.size ? result : undefined;
  } catch {
    return undefined;
  }
}

// What a page loads to compile its blocks. The public entry in
// `compiler-api.ts` adds what a server needs: the instructions for a model,
// which are long, and the corrections that repeat them.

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
