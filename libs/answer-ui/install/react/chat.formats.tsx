import { A2uiMessageSurfaces } from '@threadplane/react/a2ui';
import '@threadplane/react/a2ui/styles.css';
import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';
import { off } from './messages';

// Options for other formats leave Answer UI on. Only `false` turns it off.
const generativeUi: MessageGenerativeUi = {
  registry: { Card: ({ props }) => <h3>{String(props['title'])}</h3> },
  renderA2ui: (content) => <A2uiMessageSurfaces content={content} />,
  ...(off ? { answerUi: false } : {}),
};

export const Page = () => (
  <Chat
    placeholder="Ask something"
    generativeUi={generativeUi}
    messageActions
  />
);
