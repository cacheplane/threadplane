// @vitest-environment jsdom
import '@angular/compiler';
import {
  DeferBlockBehavior, DeferBlockState, getTestBed, TestBed,
} from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { answerUi } from './angular-chat';

beforeAll(() =>
  getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting())
);
afterAll(() => getTestBed().resetTestEnvironment());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function loading() {
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
  const loadRuntime = vi.fn(async () => ({}) as never);
  const onReload = vi.fn();
  const slot = answerUi({
    options: { loadRuntime, onReload },
    labels: { retry: 'Wait again', reload: 'Reload this page' },
  });
  const fixture = TestBed.createComponent(slot.component);
  const el = fixture.nativeElement as HTMLElement;
  for (const [name, value] of Object.entries({
    part: { type: 'answer-ui', key: '0:0', index: 0, phase: 'complete', source: 'first' },
    message: { id: 'a' },
    options: slot.options,
    labels: { unavailable: 'Unavailable', retry: 'Retry' },
  })) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  const [deferred] = await fixture.getDeferBlocks();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await deferred.render(DeferBlockState.Loading);
  return { el, fixture, deferred, loadRuntime, onReload };
}

test('a deferred renderer offers another bounded wait and cancels it on removal', async () => {
  const { el, fixture, loadRuntime } = await loading();
  vi.advanceTimersByTime(29_999);
  fixture.detectChanges();
  expect(el.querySelector('[aria-busy=true]')).toBeTruthy();
  expect(el.querySelector('button')).toBeNull();
  vi.advanceTimersByTime(1);
  fixture.detectChanges();
  expect(el.querySelector('[role=status]')?.textContent).toBe('Unavailable');
  const button = el.querySelector('button');
  expect(button?.textContent).toBe('Wait again');
  button?.focus();
  button?.click();
  fixture.detectChanges();
  expect(el.querySelector('[aria-busy=true]')).toBeTruthy();
  expect(el.contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  expect(loadRuntime).toHaveBeenCalledOnce();
  fixture.destroy();
  vi.advanceTimersByTime(1);
  expect(vi.getTimerCount()).toBe(0);
});

test('a late rejection replaces Retry with the configured reload action', async () => {
  const { el, fixture, deferred, onReload } = await loading();
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.advanceTimersByTime(30_000);
  fixture.detectChanges();
  expect(el.querySelector('button')?.textContent).toBe('Wait again');
  el.querySelector('button')?.focus();
  await deferred.render(DeferBlockState.Error);
  expect(el.contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  const button = el.querySelector('button');
  expect(button?.textContent).toBe('Reload this page');
  button?.click();
  expect(onReload).toHaveBeenCalledOnce();
  expect(report).toHaveBeenCalledOnce();
});

test('leaves focus outside the block when Retry has lost it', async () => {
  const { el, fixture } = await loading();
  vi.advanceTimersByTime(30_000);
  fixture.detectChanges();
  const button = el.querySelector('button');
  button?.focus();
  const elsewhere = document.createElement('input');
  document.body.append(elsewhere);
  try {
    elsewhere.focus();
    button?.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(elsewhere);
  } finally {
    elsewhere.remove();
  }
});
