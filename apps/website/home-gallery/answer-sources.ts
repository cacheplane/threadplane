import type { ExampleId } from './answer-messages';
import type { Framework } from './types';

const names = { chart: 'Workday', savings: 'Savings', compass: 'RunwayWind' };

export function serverCode(question: string) {
  return `import {
  messageInstructions,
  compileMessage,
} from '@threadplane/answer-ui/compiler';

export const systemPrompt = messageInstructions();
export const question =
  '${question}';

export function validateReply(markdown: string) {
  compileMessage(markdown);
  return markdown;
}`;
}

export function answerCode(id: ExampleId, framework: Framework) {
  if (framework === 'angular') {
    return `import { Component, input } from '@angular/core';
import {
  MarkdownComponent,
} from '@threadplane/angular/markdown';
import {
  AnswerUiBlockComponent,
} from '@threadplane/answer-ui/angular';
import type {
  MessagePart,
} from '@threadplane/content/message-parts';

@Component({
  selector: 'app-${id}',
  imports: [MarkdownComponent, AnswerUiBlockComponent],
  template: \`
    @for (part of parts(); track part.key) {
      @switch (part.type) {
        @case ('markdown') {
          <threadplane-markdown
            [snapshot]="part.markdown" />
        }
        @case ('answer-ui') {
          <tp-answer-ui-block
            [rowId]="rowId()" [part]="part" />
        }
      }
    }
  \`,
})
export class ${names[id]} {
  readonly rowId = input.required<string>();
  readonly parts = input.required<readonly MessagePart[]>();
}`;
  }
  return `import { Markdown } from '@threadplane/react/markdown';
import {
  AnswerUiBlock,
} from '@threadplane/answer-ui/react';
import type {
  MessagePart,
} from '@threadplane/content/message-parts';

type Props = {
  rowId: string;
  parts: readonly MessagePart[];
};

export function ${names[id]}({ rowId, parts }: Props) {
  return parts.map(part => {
    switch (part.type) {
      case 'markdown':
        return <Markdown key={part.key}
          snapshot={part.markdown} />;
      case 'answer-ui':
        return <AnswerUiBlock key={part.key}
          rowId={rowId} part={part} />;
      default:
        return null;
    }
  });
}`;
}
