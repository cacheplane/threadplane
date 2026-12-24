import { TestBed } from '@angular/core/testing';
import { RENDER_HOST } from '@threadplane/angular/render';
import { expect, it, vi } from 'vitest';
import { A2uiTextFieldComponent } from './text-field.component';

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
  const fixture = TestBed.createComponent(A2uiTextFieldComponent);
  for (const [key, value] of Object.entries(inputs))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, set, host };
}

it.each([
  ['shortText', 'text'],
  ['longText', 'textarea'],
  ['obscured', 'password'],
  ['number', 'number'],
  ['unknown', 'text'],
])('renders %s and writes typed and cleared values', (variant, type) => {
  const { host, set, fixture } = mount({
    variant,
    _bindings: { value: '/name' },
  });
  const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    'input,textarea'
  )!;
  expect(input.type).toBe(type);
  input.value = '123';
  input.dispatchEvent(new Event('input'));
  input.value = '';
  input.dispatchEvent(new Event('input'));
  expect(set.mock.calls).toEqual([
    ['/name', '123'],
    ['/name', ''],
  ]);
  fixture.componentRef.setInput('_bindings', {});
  fixture.detectChanges();
  input.dispatchEvent(new Event('input'));
  expect(set).toHaveBeenCalledTimes(2);
});

it('does not overwrite an in-progress numeric edit on a model echo', () => {
  const { host, fixture, set } = mount({
    variant: 'number', value: '7', _bindings: { value: '/amount' },
  });
  const field = host.querySelector('input')!;
  expect(field.value).toBe('7');
  // Browsers expose an unfinished minus sign as an empty value. Writing
  // that same value back erases the draft before the next digit.
  field.value = '';
  const write = vi.spyOn(field, 'value', 'set');
  field.dispatchEvent(new Event('input'));
  expect(set).toHaveBeenCalledWith('/amount', '');
  fixture.componentRef.setInput('value', '');
  fixture.detectChanges();
  expect(write).not.toHaveBeenCalled();
  field.value = '-5';
  field.dispatchEvent(new Event('input'));
  expect(set).toHaveBeenLastCalledWith('/amount', '-5');
  fixture.componentRef.setInput('value', '12');
  fixture.detectChanges();
  expect(field.value).toBe('12');
});

it('omits an absent pattern and preserves an explicit one', () => {
  const { host, fixture } = mount({ value: 'Ada' });
  const field = host.querySelector('input')!;
  expect(field.hasAttribute('pattern')).toBe(false);
  expect(field.validity.valid).toBe(true);
  fixture.componentRef.setInput('validationRegexp', '[0-9]+');
  fixture.detectChanges();
  expect(field.validity.patternMismatch).toBe(true);
});
