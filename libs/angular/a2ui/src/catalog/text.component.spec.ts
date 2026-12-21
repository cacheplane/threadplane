import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { A2uiTextComponent } from './text.component';

it.each(['h1', 'h2', 'h3', 'h4', 'h5', 'body', 'caption', undefined])(
  'applies the %s typography class and escapes literal text',
  (variant) => {
    const fixture = TestBed.createComponent(A2uiTextComponent);
    fixture.componentRef.setInput('text', '<b>Hotels</b>');
    if (variant) fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
    const span: HTMLSpanElement = fixture.nativeElement.querySelector('span');
    expect(span.classList.contains('a2ui-text-' + (variant ?? 'body'))).toBe(
      true
    );
    expect(span.textContent).toBe('<b>Hotels</b>');
    expect(span.querySelector('b')).toBeNull();
  }
);
