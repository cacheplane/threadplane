import { TestBed } from '@angular/core/testing';
import { RENDER_HOST } from '@threadplane/angular/render';
import { expect, it, vi } from 'vitest';
import { A2uiSliderComponent } from './slider.component';

function mount(inputs: Record<string, unknown> = {}) {
  const set = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RENDER_HOST,
        useValue: { set, emit: vi.fn(), result: vi.fn() },
      },
    ],
  });
  const fixture = TestBed.createComponent(A2uiSliderComponent);
  for (const [key, value] of Object.entries(inputs))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, set, host };
}

it('writes the numeric slider value with configured bounds only when bound', () => {
  const { fixture, host, set } = mount({
    _bindings: { value: '/rating' },
    min: 5,
    max: 80,
  });
  const slider = host.querySelector('input')!;
  expect([slider.type, slider.min, slider.max]).toEqual(['range', '5', '80']);
  slider.step = 'any';
  slider.value = '42.5';
  slider.dispatchEvent(new Event('input'));
  expect(set).toHaveBeenCalledWith('/rating', 42.5);
  fixture.componentRef.setInput('_bindings', {});
  fixture.detectChanges();
  slider.dispatchEvent(new Event('input'));
  expect(set).toHaveBeenCalledTimes(1);
});
