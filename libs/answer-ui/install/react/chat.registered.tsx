import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';
import { installAnswerUiStyles } from '@threadplane/answer-ui/react';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import { accepts, staged } from './messages';

// The guide's own step for a policy that forbids inline styles.
installAnswerUiStyles(document, {
  nonce: document.querySelector<HTMLMetaElement>('meta[property=csp-nonce]')
    ?.nonce,
});

const generativeUi: MessageGenerativeUi = {
  answerUi: answerUi({
    accepts,
    options: staged
      ? {
          loadRuntime: () =>
            import(
              /* @vite-ignore */ import.meta.env.BASE_URL + 'runtime/index.js'
            ),
        }
      : undefined,
  }),
};

export const Page = () => (
  <Chat
    placeholder="Ask something"
    generativeUi={generativeUi}
    messageActions
  />
);
