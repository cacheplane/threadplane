import {
  Component,
  input,
  output,
  signal,
  type OnInit,
  type OnDestroy,
} from '@angular/core';
import {
  ChatComponent,
  ChatInputComponent,
  ChatMessageListComponent,
  MessageTemplateDirective,
  ChatStreamingMdComponent,
  ChatApprovalCardComponent,
  ChatInterruptPanelComponent,
  ChatInterruptComponent,
  ChatWindowComponent,
  ChatHistorySearchPaletteComponent,
  ChatTimelineComponent,
  ChatTimelineSliderComponent,
  ChatToolCallCardComponent,
  ChatToolCallsComponent,
  ChatSubagentsComponent,
  ChatWelcomeComponent,
  ChatWelcomeSuggestionComponent,
  ChatSuggestionsComponent,
  ChatMessageComponent,
  ChatMessageEditorComponent,
  ChatMessageActionsComponent,
  ChatMessageVersionsComponent,
  TextTranscriptComponent,
  ChatReasoningComponent,
  ChatTraceComponent,
  ChatToolActivityComponent,
  ChatToolActivityGroupComponent,
  ToolObservationComponent,
  ChatSubagentCardComponent,
  ChatTypingIndicatorComponent,
  ChatGenuiSkeletonComponent,
  ChatStatusPanelComponent,
  ChatErrorComponent,
  ChatScrollBubbleComponent,
  ChatLauncherButtonComponent,
  ChatPopupComponent,
  ChatSidebarComponent,
  markdownDocument,
  mockAgent,
  type MockAgent,
} from '@threadplane/angular/chat';
import { ChatSelectComponent } from '@threadplane/angular/chat/select';
import {
  ChatThreadListComponent,
  ChatThreadSidebarComponent,
  ChatProjectListComponent,
  ChatConfirmDialogComponent,
  ChatOverflowMenuComponent,
  ChatSidenavComponent,
  ChatSidenavScrimComponent,
} from '@threadplane/angular/chat/threads';
import {
  ChatCitationsComponent,
  ChatCitationsCardComponent,
  ChatCitationPreviewComponent,
} from '@threadplane/angular/chat/citations';
import * as data from './examples';

@Component({
  selector: 'gallery-example',
  standalone: true,
  imports: [
    ChatComponent,
    ChatInputComponent,
    ChatMessageListComponent,
    MessageTemplateDirective,
    ChatStreamingMdComponent,
    ChatApprovalCardComponent,
    ChatInterruptPanelComponent,
    ChatInterruptComponent,
    ChatWindowComponent,
    ChatHistorySearchPaletteComponent,
    ChatTimelineComponent,
    ChatTimelineSliderComponent,
    ChatToolCallCardComponent,
    ChatToolCallsComponent,
    ChatSubagentsComponent,
    ChatWelcomeComponent,
    ChatWelcomeSuggestionComponent,
    ChatSuggestionsComponent,
    ChatMessageComponent,
    ChatMessageEditorComponent,
    ChatMessageActionsComponent,
    ChatMessageVersionsComponent,
    TextTranscriptComponent,
    ChatReasoningComponent,
    ChatTraceComponent,
    ChatToolActivityComponent,
    ChatToolActivityGroupComponent,
    ToolObservationComponent,
    ChatSubagentCardComponent,
    ChatTypingIndicatorComponent,
    ChatGenuiSkeletonComponent,
    ChatStatusPanelComponent,
    ChatErrorComponent,
    ChatScrollBubbleComponent,
    ChatLauncherButtonComponent,
    ChatPopupComponent,
    ChatSidebarComponent,
    ChatSelectComponent,
    ChatThreadListComponent,
    ChatThreadSidebarComponent,
    ChatProjectListComponent,
    ChatConfirmDialogComponent,
    ChatOverflowMenuComponent,
    ChatSidenavComponent,
    ChatSidenavScrimComponent,
    ChatCitationsComponent,
    ChatCitationsCardComponent,
    ChatCitationPreviewComponent,
  ],
  templateUrl: './angular.html',
})
export class AngularExample implements OnInit, OnDestroy {
  readonly name = input.required<data.Name>();
  readonly action = output<string>();
  readonly data = data;
  readonly answer = markdownDocument(
    data.messages[1].content,
    data.messages[1].delivery
  );
  readonly searchOpen = signal(false);
  readonly query = signal('');
  readonly decision = signal('');
  readonly draft = signal(data.versions[1]);
  readonly editing = signal(false);
  readonly version = signal(1);
  readonly open = signal(false);
  readonly model = signal('quick');
  readonly activeThread = signal('lisbon');
  readonly activeProject = signal('plans');
  readonly recovered = signal(false);
  readonly subagent = {
    ...data.child,
    toolCalls: [],
    messages: [{ ...data.messages[1], content: data.childReply }],
  };
  agent!: MockAgent;
  ngOnInit() {
    switch (this.name()) {
      case 'Chat':
      case 'LauncherButton':
      case 'ChatPopup':
      case 'ChatSidebar':
      case 'MessageList':
        this.agent = mockAgent({ ...data.chatSession, commands: [] });
        break;
      case 'Subagents':
        this.agent = mockAgent({ subagents: data.activeChildren });
        break;
      case 'ToolCalls':
        this.agent = mockAgent({ toolCalls: data.toolCalls });
        break;
      case 'Interrupt':
      case 'InterruptPanel':
        this.agent = mockAgent({
          interrupts: [{ id: 'train', value: data.review }],
        });
        break;
      case 'Timeline':
      case 'TimelineSlider':
        this.agent = mockAgent({ checkpoints: data.checkpoints });
        break;
      case 'TypingIndicator':
        this.agent = mockAgent({ status: 'running' });
        break;
      case 'ChatError':
        this.agent = mockAgent({
          error: data.error,
          status: 'error',
          onRetry: () => {
            this.recovered.set(true);
          },
        });
        break;
      default:
        this.agent = mockAgent({ commands: [] });
    }
  }
  ngOnDestroy() {
    void this.agent.fake.session.dispose();
  }
}
