import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { OutputEmitterRef } from '@angular/core';
import { ChatSuggestionsComponent } from './chat-suggestions.component';

describe('ChatSuggestionsComponent', () => {

  it('suggestions signal defaults to empty array', () => {
    TestBed.configureTestingModule({});
    TestBed.runInInjectionContext(() => {
      const instance = new ChatSuggestionsComponent();
      expect(instance.suggestions()).toEqual([]);
    });
  });

  it('has a selected output', () => {
    TestBed.configureTestingModule({});
    TestBed.runInInjectionContext(() => {
      const instance = new ChatSuggestionsComponent();
      expect(instance.selected).toBeInstanceOf(OutputEmitterRef);
    });
  });

  it('renders no buttons when suggestions is empty', () => {
    TestBed.configureTestingModule({});
    const fx = TestBed.createComponent(ChatSuggestionsComponent);
    fx.detectChanges();
    const buttons = (fx.nativeElement as HTMLElement).querySelectorAll('.chat-suggestion');
    expect(buttons.length).toBe(0);
  });
});
