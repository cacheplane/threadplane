import '@angular/compiler';
import { Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { A2uiV1SurfaceComponent } from '@threadplane/angular/a2ui/v1';
import { read, subscribe } from './guest';

@Component({
  selector: 'guest-app',
  imports: [A2uiV1SurfaceComponent],
  template: `
    <p role="status">{{ view().message }}</p>
    @if (view().form; as form) {
    <a2ui-v1-surface [runtime]="form.runtime" [surfaceId]="form.surfaceId" />
    } @if (view().button; as button) {
    <button (click)="button.run()">{{ button.label }}</button>
    } @if (view().decline; as decline) {
    <button (click)="decline()">Decline</button> }
  `,
})
class Guest {
  view = signal(read());
  unsubscribe = subscribe(() => this.view.set(read()));
  ngOnDestroy() {
    this.unsubscribe();
  }
}
void bootstrapApplication(Guest);
