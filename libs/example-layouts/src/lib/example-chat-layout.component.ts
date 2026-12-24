import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { ExampleLayout } from './example-layout';

@Component({
  selector: 'example-chat-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ex-shell' },
  encapsulation: ViewEncapsulation.None,
  styleUrl: './adaptive.css',
  templateUrl: './example-layout.html',
})
export class ExampleChatLayoutComponent extends ExampleLayout {
  protected readonly render = false;
}
