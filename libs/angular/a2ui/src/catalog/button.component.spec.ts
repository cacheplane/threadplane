import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { A2uiButtonComponent } from './button.component';

it.each(['primary', 'default', 'borderless', 'unknown'])(
  'renders the %s button style and respects disabled state',
  (variant) => {
    const fixture = TestBed.createComponent(A2uiButtonComponent);
    const emit = vi.fn();
    fixture.componentRef.setInput('spec', { root: 'root', elements: {} });
    fixture.componentRef.setInput('variant', variant);
    fixture.componentRef.setInput('emit', emit);
    fixture.detectChanges();
    const button: HTMLButtonElement =
      fixture.nativeElement.querySelector('button');
    expect(button.hasAttribute('aria-haspopup')).toBe(false);
    expect(button.hasAttribute('aria-expanded')).toBe(false);
    expect(
      button.classList.contains(
        'a2ui-btn--' + (variant === 'unknown' ? 'default' : variant)
      )
    ).toBe(true);
    button.click();
    expect(emit).toHaveBeenCalledWith('click');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    button.click();
    expect(emit).toHaveBeenCalledTimes(1);
  }
);
