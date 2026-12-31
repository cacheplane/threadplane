import '@angular/compiler';
import { NgComponentOutlet } from '@angular/common';
import { Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { answerUi } from '../../src/angular-chat';
import { benchmark, labels, options, type Turn } from './page';

@Component({
  selector: 'main',
  standalone: true,
  imports: [NgComponentOutlet],
  template: `
    @for (turn of turns(); track turn.id) {
    <article>
      <p>{{ turn.prompt }}</p>
      @if (turn.part) {
      <ng-container
        *ngComponentOutlet="
          chat.component;
          inputs: {
            part: turn.part,
            message: turn,
            options: chat.options,
            labels
          }
        "
      />
      }
    </article>
    }
  `,
})
class Transcript {
  readonly chat = answerUi({ options });
  readonly labels = labels;
  readonly turns = signal<Turn[]>([]);
}

const app = await bootstrapApplication(Transcript);
const transcript: Transcript = app.components[0].instance;
benchmark(
  (turns) => transcript.turns.set(turns),
  () => app.destroy()
);
