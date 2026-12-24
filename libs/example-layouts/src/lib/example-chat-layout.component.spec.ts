import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ExampleChatLayoutComponent } from './example-chat-layout.component';

@Component({
  imports: [ExampleChatLayoutComponent],
  template: `
    <example-chat-layout example="chat/messages" title="Chat messages" description="Watch an answer arrive.">
      <button headerActions type="button">New conversation</button>
      <textarea main></textarea>
      <ul about><li>Message list</li></ul>
    </example-chat-layout>
  `,
})
class MessagesHost {}

@Component({
  imports: [ExampleChatLayoutComponent],
  template: `
    <example-chat-layout example="deep-agents/planning" title="Flight planning" description="Follow the plan.">
      <textarea main></textarea>
      <input sidebar />
    </example-chat-layout>
  `,
})
class PlanningHost {}

describe('ExampleChatLayoutComponent', () => {
  it('gives guide-only examples a full workspace with a first action and a labelled About dialog', () => {
    const fixture = TestBed.createComponent(MessagesHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('header h1')?.textContent).toBe('Chat messages');
    expect(el.querySelector('header [headerActions]')?.textContent).toBe('New conversation');
    expect(el.querySelector('.ex-task textarea')).toBeTruthy();
    expect(el.querySelector('.ex-hint')?.textContent).toContain('Send a question');
    expect(el.querySelector('aside, .ex-toggle, .ex-switch')).toBeNull();

    const dialog = el.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(false);
    expect(dialog.querySelector('h2')?.textContent).toBe('About this example');
    expect(dialog.getAttribute('aria-labelledby')).toBe(dialog.querySelector('h2')?.id);
    expect(dialog.querySelector('p')?.textContent).toBe('Watch an answer arrive.');
    expect(dialog.querySelector('li')?.textContent).toBe('Message list');
    // jsdom has no native modal implementation.
    dialog.showModal = vi.fn();
    dialog.close = vi.fn();
    el.querySelector<HTMLButtonElement>('button[aria-label="About this example"]')?.click();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    dialog.querySelector('button')?.click();
    expect(dialog.close).toHaveBeenCalledOnce();
  });

  it('keeps the draft and live panel mounted across independent wide and compact controls', () => {
    const fixture = TestBed.createComponent(PlanningHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const layout = el.querySelector('.ex-layout') as HTMLElement;
    const draft = el.querySelector('textarea') as HTMLTextAreaElement;
    const panel = el.querySelector('aside[aria-label="Plan"] input') as HTMLInputElement;
    const toggle = el.querySelector('.ex-toggle') as HTMLButtonElement;
    const [chat, plan] = Array.from(el.querySelectorAll<HTMLButtonElement>('.ex-switch button'));
    expect(el.querySelector('.ex-task .ex-notice')?.textContent).toContain('Fixed aviation data');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(chat.textContent?.trim()).toBe('Chat');
    expect(plan.textContent?.trim()).toBe('Plan');
    expect(chat.getAttribute('aria-pressed')).toBe('true');
    draft.value = 'Unsent';
    panel.value = 'Selection';
    toggle.click();
    plan.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(layout.classList.contains('ex-collapsed')).toBe(true);
    expect(chat.getAttribute('aria-pressed')).toBe('false');
    expect(plan.getAttribute('aria-pressed')).toBe('true');
    expect(layout.classList.contains('ex-show-panel')).toBe(true);
    chat.click();
    fixture.detectChanges();
    expect(layout.classList.contains('ex-show-panel')).toBe(false);
    expect(layout.classList.contains('ex-collapsed')).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(layout.classList.contains('ex-collapsed')).toBe(false);
    expect(el.querySelector('textarea')?.value).toBe('Unsent');
    expect(el.querySelector<HTMLInputElement>('aside input')?.value).toBe('Selection');
  });
});
