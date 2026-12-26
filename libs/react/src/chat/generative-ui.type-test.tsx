import type { ReactNode } from 'react';
import type { Message } from '@threadplane/core';
import type {
  AnswerUiPart,
  MessageParts,
} from '@threadplane/content/messages';
import {
  Chat,
  MessageList,
  type ChatProps,
  type AnswerUiPartLabels,
  type AnswerUiPartProps,
  type MessageGenerativeUi,
  type MessageAnswerUi,
  type MessageListProps,
  type MessageSourceLabels,
} from './index';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B
  ? 1
  : 2
  ? true
  : false;
type Assert<T extends true> = T;

export type LabelsContract = Assert<
  Equal<
    AnswerUiPartLabels,
    {
      readonly incomplete: string;
      readonly unavailable: string;
      readonly retry: string;
      readonly waiting?: string;
      readonly run?: string;
    }
  >
>;
export type PartPropsContract = Assert<
  Equal<
    AnswerUiPartProps,
    {
      readonly part: AnswerUiPart;
      readonly message: Message;
      readonly labels: AnswerUiPartLabels;
    }
  >
>;
export type AnswerUiContract = Assert<
  Equal<
    MessageAnswerUi,
    {
      readonly accepts?: (message: Message) => boolean;
      readonly render?: (props: AnswerUiPartProps) => ReactNode;
      readonly labels?: Partial<AnswerUiPartLabels>;
      readonly parts?: () => MessageParts;
    }
  >
>;
export type SlotContract = Assert<
  Equal<MessageGenerativeUi['answerUi'], false | MessageAnswerUi | undefined>
>;
export type ChatSlotContract = Assert<
  Equal<ChatProps['generativeUi'], MessageListProps['generativeUi']>
>;

declare const session: ChatProps['session'];
declare const props: AnswerUiPartProps;
const key: string = props.part.key;
const phase: 'streaming' | 'closed' | 'complete' | 'incomplete' =
  props.part.phase;
declare const other: AnswerUiPart;
// @ts-expect-error The part is readonly.
props.part = other;
// @ts-expect-error Labels are readonly.
props.labels.retry = 'Again';
void [key, phase];

const answers: MessageAnswerUi = {
  accepts: (message) => message.role === 'assistant',
  render: ({ part, message, labels }) => (
    <section title={labels.retry}>
      {message.id} {part.index} {part.epoch} {part.source}
    </section>
  ),
  labels: { incomplete: 'Unfinished' },
};
const sourceLabels: MessageSourceLabels = { answerUi: 'Program' };
<Chat
  session={session}
  generativeUi={{ answerUi: answers, sourceDetails: sourceLabels }}
/>;
<MessageList rows={[]} generativeUi={{ answerUi: answers }} />;

// Chat has a rule, a renderer and labels of its own.
const noAccepts: MessageAnswerUi = { render: () => null };
const noRender: MessageAnswerUi = { accepts: () => true };
const labelsOnly: MessageAnswerUi = {
  labels: { waiting: 'From before', run: 'Start' },
};
<Chat session={session} />;
<Chat session={session} generativeUi={{ answerUi: false }} />;
<Chat session={session} generativeUi={{ answerUi: labelsOnly }} />;
// @ts-expect-error On is the default, so there is nothing to turn on.
<Chat session={session} generativeUi={{ answerUi: true }} />;
const wrongAccepts: MessageAnswerUi = {
  // @ts-expect-error Authorization answers with a boolean.
  accepts: () => 'yes',
  render: () => null,
};
const unknownLabel: MessageAnswerUi = {
  accepts: () => true,
  render: () => null,
  // @ts-expect-error Only the five labels exist.
  labels: { rejected: 'No' },
};
void [noAccepts, noRender, wrongAccepts, unknownLabel];

// The prototype's props are gone.
// @ts-expect-error Replaced by generativeUi.answerUi.
<Chat session={session} renderInteractiveAnswer={() => null} />;
// @ts-expect-error Replaced by generativeUi.answerUi.
<MessageList rows={[]} renderInteractiveAnswer={() => null} />;
