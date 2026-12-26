import {
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
  type OnInit,
  type OnDestroy,
} from '@angular/core';
import { A2uiMessageSurfacesComponent } from '@threadplane/angular/a2ui';
import {
  ChatComponent,
  ChatInputComponent,
  ChatMessageListComponent,
  MessageTemplateDirective,
  ChatStreamingMdComponent,
  ChatApprovalCardComponent,
  ChatApprovalRecordComponent,
  ChatInterruptPanelComponent,
  ChatInterruptComponent,
  ChatWindowComponent,
  ChatHistorySearchPaletteComponent,
  ChatTimelineComponent,
  ChatTimelineSliderComponent,
  ChatToolCallCardComponent,
  ChatToolCallsComponent,
  ChatToolViewsComponent,
  ChatGenerativeUiComponent,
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
import { ChatDebugComponent } from '@threadplane/angular/chat/debug';
import { defineAngularRegistry } from '@threadplane/angular/render';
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

const views = { find_trains: ChatStatusPanelComponent };
const registry = defineAngularRegistry(views);

@Component({
  selector: 'gallery-example',
  standalone: true,
  imports: [
    A2uiMessageSurfacesComponent,
    ChatComponent,
    ChatInputComponent,
    ChatMessageListComponent,
    MessageTemplateDirective,
    ChatStreamingMdComponent,
    ChatApprovalCardComponent,
    ChatApprovalRecordComponent,
    ChatInterruptPanelComponent,
    ChatInterruptComponent,
    ChatWindowComponent,
    ChatHistorySearchPaletteComponent,
    ChatTimelineComponent,
    ChatTimelineSliderComponent,
    ChatToolCallCardComponent,
    ChatToolCallsComponent,
    ChatToolViewsComponent,
    ChatGenerativeUiComponent,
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
    ChatDebugComponent,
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
  readonly preview = input.required<data.Preview>();
  readonly changePreview = output<data.PreviewAction>();
  readonly action = output<string>();
  readonly selectTrain = () => this.action.emit('09:30 train selected');
  readonly data = data;
  readonly registry = registry;
  readonly views = views;
  readonly spec = data.statusSpec(data.fare);
  readonly markdown = markdownDocument(
    data.markdown,
    data.messages[1].delivery
  );
  readonly threads = signal(data.threads);
  readonly projects = signal(data.projects);
  readonly threadActions = {
    rename: async (id: string, title: string) =>
      this.threads.update((rows) =>
        rows.map((row) => (row.id === id ? { ...row, title } : row))
      ),
  };
  readonly projectActions = {
    rename: async (id: string, name: string) =>
      this.projects.update((rows) =>
        rows.map((row) => (row.id === id ? { ...row, name } : row))
      ),
  };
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
  private readonly panelTrigger = viewChild('panelTrigger', { read: ElementRef<HTMLElement> });

  setPanelOpen(open: boolean) {
    this.open.set(open);
    if (open) return;
    // Closing unmounts the whole preview, including its built-in launcher.
    const trigger = this.panelTrigger()?.nativeElement;
    const button = trigger instanceof HTMLButtonElement ? trigger : trigger?.querySelector('button');
    button?.focus();
  }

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
        this.agent = mockAgent({ toolCalls: this.preview().calls });
        break;
      case 'ToolViews':
        this.agent = mockAgent({
          toolCalls: [
            { ...data.trainCall, result: JSON.stringify(data.train) },
          ],
        });
        break;
      case 'Interrupt':
      case 'InterruptPanel':
        this.agent = mockAgent({
          interrupts: [{ id: 'train', value: data.review }],
        });
        break;
      case 'Timeline':
      case 'TimelineSlider':
      case 'ChatDebug':
        this.agent = mockAgent({
          checkpoints: data.checkpoints,
          state: data.tripState,
        });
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
