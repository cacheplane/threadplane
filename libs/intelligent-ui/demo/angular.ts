// The demo bootstraps a static, developer-authored template. Guest code is
// never passed to Angular's compiler.
import '@angular/compiler';
import { bootstrapApplication } from '@angular/platform-browser';
import { AnswerView } from './answer-view';
import type { Frame } from '../src/api';
export async function mount(input: AnswerView['input']) {
  const app = await bootstrapApplication(AnswerView);
  const view: AnswerView = app.components[0].instance;
  view.input = input;
  return (frame: Frame) => view.nodes.set(frame.nodes);
}
