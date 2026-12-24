import { TestBed } from '@angular/core/testing';
import { describe, it, expect } from 'vitest';
import { A2uiIconComponent, toMaterialSymbolName } from './icon.component';

it('switches between a local ligature, an inline path and an absent icon', () => {
  const fixture = TestBed.createComponent(A2uiIconComponent);
  const host: HTMLElement = fixture.nativeElement;
  fixture.componentRef.setInput('name', 'arrowForward');
  fixture.detectChanges();
  expect(host.querySelector('span')?.textContent).toBe('arrow_forward');
  fixture.componentRef.setInput('name', { svgPath: 'M480-480Z' });
  fixture.detectChanges();
  expect(host.querySelector('path')?.getAttribute('d')).toBe('M480-480Z');
  expect(host.querySelector('span')).toBeNull();
  fixture.componentRef.setInput('name', undefined);
  fixture.detectChanges();
  expect(host.querySelector('svg,span')).toBeNull();
});

describe('toMaterialSymbolName', () => {
  it('converts camelCase identifiers to snake_case ligatures', () => {
    expect(toMaterialSymbolName('accountCircle')).toBe('account_circle');
    expect(toMaterialSymbolName('shoppingCart')).toBe('shopping_cart');
    expect(toMaterialSymbolName('moreVert')).toBe('more_vert');
    expect(toMaterialSymbolName('visibilityOff')).toBe('visibility_off');
    expect(toMaterialSymbolName('arrowForward')).toBe('arrow_forward');
  });

  it('passes single-word and already-snake_case names through unchanged', () => {
    expect(toMaterialSymbolName('check')).toBe('check');
    expect(toMaterialSymbolName('star')).toBe('star');
    expect(toMaterialSymbolName('trending_up')).toBe('trending_up');
  });

  it('leaves non-identifier glyphs (emoji) untouched', () => {
    expect(toMaterialSymbolName('✓')).toBe('✓');
    expect(toMaterialSymbolName('⚠️')).toBe('⚠️');
  });
});
