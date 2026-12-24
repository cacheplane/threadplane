import type { ReactNode } from 'react';
import type { Message } from '@threadplane/core';
import type {
  InteractivePart,
  MessageParts,
} from '@threadplane/content/messages';
import {
  Chat,
  MessageList,
  type ChatProps,
  type InteractivePartLabels,
  type InteractivePartProps,
  type MessageGenerativeUi,
  type MessageIntelligentUi,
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
    InteractivePartLabels,
    {
      readonly incomplete: string;
      readonly unavailable: string;
      readonly retry: string;
    }
  >
>;
export type PartPropsContract = Assert<
  Equal<
    InteractivePartProps,
    {
      readonly part: InteractivePart;
      readonly message: Message;
      readonly labels: InteractivePartLabels;
    }
  >
>;
export type IntelligentUiContract = Assert<
  Equal<
    MessageIntelligentUi,
    {
      readonly accepts: (message: Message) => boolean;
      readonly render: (props: InteractivePartProps) => ReactNode;
      readonly labels?: Partial<InteractivePartLabels>;
      readonly parts?: () => MessageParts;
    }
  >
>;
export type SlotContract = Assert<
  Equal<MessageGenerativeUi['intelligentUi'], MessageIntelligentUi | undefined>
>;
export type ChatSlotContract = Assert<
  Equal<ChatProps['generativeUi'], MessageListProps['generativeUi']>
>;

declare const session: ChatProps['session'];
declare const props: InteractivePartProps;
const key: string = props.part.key;
const phase: 'streaming' | 'closed' | 'complete' | 'incomplete' =
  props.part.phase;
declare const other: InteractivePart;
// @ts-expect-error The part is readonly.
props.part = other;
// @ts-expect-error Labels are readonly.
props.labels.retry = 'Again';
void [key, phase];

const answers: MessageIntelligentUi = {
  accepts: (message) => message.role === 'assistant',
  render: ({ part, message, labels }) => (
    <section title={labels.retry}>
      {message.id} {part.index} {part.epoch} {part.source}
    </section>
  ),
  labels: { incomplete: 'Unfinished' },
};
const sourceLabels: MessageSourceLabels = { intelligentUi: 'Program' };
<Chat
  session={session}
  generativeUi={{ intelligentUi: answers, sourceDetails: sourceLabels }}
/>;
<MessageList rows={[]} generativeUi={{ intelligentUi: answers }} />;

// @ts-expect-error A renderer needs its authorization.
const noAccepts: MessageIntelligentUi = { render: () => null };
// @ts-expect-error A renderer needs its render function.
const noRender: MessageIntelligentUi = { accepts: () => true };
const wrongAccepts: MessageIntelligentUi = {
  // @ts-expect-error Authorization answers with a boolean.
  accepts: () => 'yes',
  render: () => null,
};
const unknownLabel: MessageIntelligentUi = {
  accepts: () => true,
  render: () => null,
  // @ts-expect-error Only the three labels exist.
  labels: { rejected: 'No' },
};
void [noAccepts, noRender, wrongAccepts, unknownLabel];

// The prototype's props are gone.
// @ts-expect-error Replaced by generativeUi.intelligentUi.
<Chat session={session} renderInteractiveAnswer={() => null} />;
// @ts-expect-error Replaced by generativeUi.intelligentUi.
<MessageList rows={[]} renderInteractiveAnswer={() => null} />;
