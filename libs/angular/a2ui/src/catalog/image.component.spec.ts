import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { A2uiImageComponent } from './image.component';

it.each(['contain', 'cover', 'fill', 'none', 'scaleDown', 'unknown'])(
  'maps the %s fit to the image and preserves the description',
  (fit) => {
    const fixture = TestBed.createComponent(A2uiImageComponent);
    fixture.componentRef.setInput('url', 'lisbon.webp');
    fixture.componentRef.setInput('description', 'Lisbon');
    fixture.componentRef.setInput('fit', fit);
    fixture.detectChanges();
    const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
    expect(image.alt).toBe('Lisbon');
    expect(image.style.objectFit).toBe(
      fit === 'scaleDown' ? 'scale-down' : fit === 'unknown' ? 'fill' : fit
    );
    expect(image.classList.contains('a2ui-img--mediumFeature')).toBe(true);
  }
);

it.each([
  'icon',
  'avatar',
  'smallFeature',
  'mediumFeature',
  'largeFeature',
  'header',
])('sets the %s sizing class', (variant) => {
  const fixture = TestBed.createComponent(A2uiImageComponent);
  fixture.componentRef.setInput('url', 'lisbon.webp');
  fixture.componentRef.setInput('variant', variant);
  fixture.detectChanges();
  expect(
    fixture.nativeElement
      .querySelector('img')
      .classList.contains('a2ui-img--' + variant)
  ).toBe(true);
});
