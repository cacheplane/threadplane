// @vitest-environment jsdom
import '@angular/compiler';
import { CSP_NONCE, type Type } from '@angular/core';
import { getTestBed, TestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  AnswerUiViewComponent,
  AnswerUiBlockComponent,
  answerUi,
} from './angular';

// A Content Security Policy with `style-src 'self' 'nonce-...'` blocks a
// <style> element without the nonce and every style attribute written as text.
beforeAll(() => {
  getTestBed().initTestEnvironment(
    BrowserTestingModule,
    platformBrowserTesting()
  );
});
const sheet = () => document.head.querySelector('style[data-tp-answer-ui]');
beforeEach(() => sheet()?.remove());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

const part = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  phase: 'incomplete',
  source: '',
};
function mount(type: Type<unknown>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(inputs))
    fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

test.each<[string, Type<unknown>, Record<string, unknown>]>([
  ['view', AnswerUiViewComponent, { frame: null, input: vi.fn() }],
  ['answer', AnswerUiBlockComponent, { part }],
])(
  "the style sheet of the ready-made %s carries Angular's nonce",
  (_, type, inputs) => {
    TestBed.configureTestingModule({
      providers: [{ provide: CSP_NONCE, useValue: 'r4nd0m' }],
    });
    mount(type, inputs);
    expect(sheet()?.getAttribute('nonce')).toBe('r4nd0m');
  }
);

test('the style sheet carries no nonce when the application has none', () => {
  mount(AnswerUiBlockComponent, { part });
  expect(sheet()).not.toBeNull();
  expect(sheet()?.hasAttribute('nonce')).toBe(false);
});

test('the chat host takes no box and needs no style attribute', () => {
  const attributes = vi.spyOn(Element.prototype, 'setAttribute');
  const slot = answerUi({ accepts: () => true });
  const host = mount(slot.component, { part, options: slot.options });
  document.body.append(host);
  expect(getComputedStyle(host).display).toBe('contents');
  host.remove();
  expect(attributes.mock.calls.filter(([name]) => name === 'style')).toEqual([]);
});
