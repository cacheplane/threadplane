import { createCompiler } from '../src/compiler';
import type { LiveEvent } from '../src/live';

export type ModelEvent = { type: string; delta?: unknown };
export class StreamFailure extends Error {}

export async function compileEvents(
  events: AsyncIterable<ModelEvent>,
  emit: (event: LiveEvent) => void,
  jsx = false
) {
  let revision = 0;
  const compiler = createCompiler((program) => {
    revision = program.revision;
    emit({ type: 'program', program });
  }, 'live');
  let lines = 1;
  let rejected: StreamFailure | undefined;
  let firstLine = '',
    partial = '',
    ended = false;
  function compile(text?: string) {
    if (rejected) return;
    try {
      if (text === undefined) compiler.finish();
      else compiler.push(text);
    } catch (error) {
      if (jsx && error instanceof Error) {
        // Only the local compiler runs here. Provider errors stay redacted.
        // Freeze at the first error. Keep collecting the remaining source
        // for local editing and repair, without publishing further programs.
        rejected = new StreamFailure(
          ('Unsupported or incomplete UI. ' + error.message).slice(0, 200)
        );
        return;
      }
      throw new StreamFailure(
        'Unsupported or incomplete UI near line ' +
          lines +
          '. Check Source and try a simpler prompt.'
      );
    }
  }
  // The model authors only JSX. Supply the transport delimiters here so
  // source in the editor and incremental compiler always agree.
  function push(text: string) {
    emit({ type: 'delta', text });
    compile(text);
    lines += text.split('\n').length - 1;
  }
  if (jsx) push(':::jsx\n');
  for await (const event of events) {
    switch (event.type) {
      case 'response.output_text.delta': {
        if (typeof event.delta !== 'string')
          throw new StreamFailure('Invalid text delta.');
        if (ended) break;
        // Hook prompts request one stack. A model sometimes begins another
        // region in the very same delta. Stop at a line-leading closing tag,
        // even across token boundaries. Still require provider completion.
        let text = event.delta;
        if (!jsx && !firstLine.includes('\n')) firstLine += text;
        if (firstLine.trimStart().startsWith(':::hooks')) {
          const joined = partial + text;
          const close = /(?:^|\n)[ \t]*<\/stack>/.exec(joined);
          if (close) {
            text = text.slice(
              0,
              close.index + close[0].length - partial.length
            );
            ended = true;
          }
          partial = joined.slice(joined.lastIndexOf('\n') + 1);
        }
        push(text);
        break;
      }
      case 'response.completed':
        if (jsx) push('\n:::\n');
        compile();
        if (rejected) throw rejected;
        emit({ type: 'done', revision });
        return;
      case 'response.refusal.delta':
      case 'response.refusal.done':
        throw new StreamFailure('The model declined this request.');
      case 'response.incomplete':
        throw new StreamFailure(
          'The response was incomplete. Try a shorter request.'
        );
      case 'response.failed':
      case 'error':
        throw new StreamFailure('OpenAI could not finish the response.');
    }
  }
  throw new StreamFailure('The provider disconnected before completion.');
}
