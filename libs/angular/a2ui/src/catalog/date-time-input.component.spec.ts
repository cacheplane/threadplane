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

it('maps UTC and offsets to local values and bounds without writing on display', () => {
  const start = '2027-01-02T02:30:00Z';
  const min = '2027-01-01T02:00:00+05:30';
  const max = '2027-01-03T02:30:00-04:00';
  const local = (iso: string) => {
    const instant = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}T${pad(instant.getHours())}:${pad(instant.getMinutes())}`;
  };
  const { host, fixture, set } = mount({
    enableDate: true, enableTime: true, value: start, min, max, _bindings: { value: '/when' },
  });
  const field = host.querySelector('input')!;
  expect([field.value, field.min, field.max]).toEqual([start, min, max].map(local));
  expect(field.validity.valid).toBe(true);
  fixture.componentRef.setInput('enableDate', false);
  fixture.detectChanges();
  expect(field.value).toBe(local(start).slice(11));
  fixture.componentRef.setInput('enableTime', false);
  fixture.componentRef.setInput('enableDate', true);
  fixture.detectChanges();
  expect(field.value).toBe(local(start).slice(0, 10));
  fixture.componentRef.setInput('value', '2027-02-03T08:45:00');
  fixture.componentRef.setInput('min', 'not-a-date');
  fixture.detectChanges();
  expect(field.value).toBe('2027-02-03');
  expect(field.hasAttribute('min')).toBe(false);
  expect(set).not.toHaveBeenCalled();
});

it('accepts a time with seconds without a minute step mismatch', () => {
  const { host } = mount({ enableTime: true, enableDate: false, value: '12:34:22' });
  const field = host.querySelector('input')!;
  expect(field.value).toBe('12:34:22');
  expect(field.validity.stepMismatch).toBe(false);
});
