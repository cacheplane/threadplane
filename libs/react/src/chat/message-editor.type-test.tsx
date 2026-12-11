import {
  Chat,
  MessageEditor,
  MessageList,
  type ChatProps,
  type MessageEditorProps,
  type MessageListProps,
} from './index.js';
import type { AgentMessageVersions } from '@threadplane/core';
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B
  ? 1
  : 2
  ? true
  : false;
type Assert<T extends true> = T;
export type EditorContract = Assert<
  Equal<
    MessageEditorProps,
    {
      readonly content: string;
      readonly notice?: string;
      readonly disabled?: boolean;
      readonly onSend: (text: string) => void;
      readonly onCancel: () => void;
      readonly className?: string;
    }
  >
>;
export type ListVersionsContract = Assert<
  Equal<
    MessageListProps['versions'],
    Readonly<Record<string, AgentMessageVersions>> | undefined
  >
>;
export type ListSelectContract = Assert<
  Equal<
    MessageListProps['onSelectVersion'],
    ((messageId: string, index: number) => void) | undefined
  >
>;
export type BranchContract = Assert<
  Equal<
    ChatProps['onBranchChange'],
    ((branch: string | undefined) => void) | undefined
  >
>;
<MessageEditor
  content="Hello"
  onSend={(text) => void text}
  onCancel={() => undefined}
/>;
<MessageEditor
  content="Hello"
  notice="Later messages will be removed"
  disabled
  onSend={(text) => void text}
  onCancel={() => undefined}
/>;
// @ts-expect-error The editor needs the text it opens with.
<MessageEditor onSend={() => undefined} onCancel={() => undefined} />;
<MessageEditor
  content="Hello"
  // @ts-expect-error Send gives the edited text.
  onSend={(text: number) => void text}
  onCancel={() => undefined}
/>;
<MessageList
  rows={[]}
  versions={{ u1: { index: 0, count: 2 } }}
  onSelectVersion={(messageId, index) => void [messageId, index]}
  messageActions={{ onEdit: (messageId, content) => void [messageId, content] }}
/>;
<MessageList
  rows={[]}
  // @ts-expect-error onEdit receives the message id and the edited text.
  messageActions={{ onEdit: (messageId: number) => void messageId }}
/>;
declare const session: NonNullable<ChatProps['session']>;
<Chat session={session} onBranchChange={(branch) => void branch?.length} />;
// @ts-expect-error onBranchChange is a callback.
<Chat session={session} onBranchChange="branch" />;
