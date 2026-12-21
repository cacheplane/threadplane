import { TestBed } from '@angular/core/testing';
import { RENDER_HOST } from '@threadplane/angular/render';
import { expect, it, vi } from 'vitest';
import { A2uiDateTimeInputComponent } from './date-time-input.component';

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
  const fixture = TestBed.createComponent(A2uiDateTimeInputComponent);
  for (const [key, value] of Object.entries(inputs))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, set, host };
}

it.each([
  { enableDate: true, enableTime: false, type: 'date', value: '2026-04-15' },
  { enableDate: false, enableTime: true, type: 'time', value: '14:30' },
  {
    enableDate: true,
    enableTime: true,
    type: 'datetime-local',
    value: '2026-04-15T14:30',
  },
  { enableDate: false, enableTime: false, type: 'date', value: '2026-04-15' },
])(
  'writes a local $type value and respects omitted bindings',
  ({ enableDate, enableTime, type, value }) => {
    const { host, set, fixture } = mount({
      enableDate,
      enableTime,
      _bindings: { value: '/when' },
    });
    const control = host.querySelector('input')!;
    expect(control.type).toBe(type);
    control.value = value;
    control.dispatchEvent(new Event('change'));
    expect(set).toHaveBeenCalledWith('/when', value);
    fixture.componentRef.setInput('_bindings', {});
    fixture.detectChanges();
    control.dispatchEvent(new Event('change'));
    expect(set).toHaveBeenCalledTimes(1);
  }
);

it('adds and removes ISO bounds', () => {
  const { host, fixture } = mount({ min: '2026-01-01', max: '2026-12-31' });
  const control = host.querySelector('input')!;
  expect([control.min, control.max]).toEqual(['2026-01-01', '2026-12-31']);
  fixture.componentRef.setInput('min', undefined);
  fixture.componentRef.setInput('max', '');
  fixture.detectChanges();
  expect(control.hasAttribute('min')).toBe(false);
  expect(control.hasAttribute('max')).toBe(false);
});
