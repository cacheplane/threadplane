// The demo bootstraps a static, developer-authored template. Guest code is
// never passed to Angular's compiler.
import '@angular/compiler';
import { bootstrapApplication } from '@angular/platform-browser';
import { AnswerUiView } from './answer-ui-view';
import type { Frame } from '../src/api';
export async function mount(input: AnswerUiView['input']) {
  const app = await bootstrapApplication(AnswerUiView);
  const view: AnswerUiView = app.components[0].instance;
  view.input = input;
  return (frame: Frame) => view.nodes.set(frame.nodes);
}
