import '@angular/compiler';
import { Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { read, subscribe } from './approval';
@Component({
  selector: 'meeting-app',
  template: `
    <p role="status">{{ view().message }}</p>
    @for (action of view().actions; track action) {
    <button (click)="action.run()">{{ action.label }}</button>
    }
  `,
})
class Meeting {
  view = signal(read());
  unsubscribe = subscribe(() => this.view.set(read()));
  ngOnDestroy() {
    this.unsubscribe();
  }
}
void bootstrapApplication(Meeting);
