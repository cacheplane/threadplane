import { catalog, renderer } from './a2ui';
import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { ChatComponent } from '@threadplane/angular/chat';
import { AgUiShell } from '../shell/ag-ui-shell.component';
import { WelcomeSuggestionsComponent } from './welcome-suggestions.component';

@Component({
  selector: 'embed-mode',
  standalone: true,
  imports: [ChatComponent, WelcomeSuggestionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <chat
      [agent]="agent"
      [clientTools]="shell.clientTools"
      [views]="catalog" [a2ui]="a2ui" [answerUi]="shell.answers"
      [modelOptions]="shell.modelOptions()"
      [selectedModel]="shell.model()"
      (selectedModelChange)="shell.onModelChange($event)"
    >
      <welcome-suggestions chatWelcomeSuggestions [appModeOn]="shell.appMode() === 'on'" (selected)="send($event)" />
    </chat>
  `,
  styles: [`
    :host { display: block; flex: 1; min-height: 0; }
  `],
})
export class EmbedMode {
  protected readonly agent = inject(AgUiShell).agent;
  protected readonly shell = inject(AgUiShell);
  protected readonly catalog = catalog;
  protected readonly a2ui = renderer;

  protected send(text: string): void {
    void this.agent.submit({ message: text });
  }
}
