import { AnswerUiBlock } from '@threadplane/answer-ui/react';
import { Markdown } from '@threadplane/react/markdown';
import { reply } from './quickstart-answer-message';

export default function ReactAnswer() {
  return (
    <div className="native react">
      <Markdown snapshot={reply.markdown} />
      <AnswerUiBlock part={reply.block} />
    </div>
  );
}
