import { TestBed } from '@angular/core/testing';
import { RENDER_HOST } from '@threadplane/angular/render';
import { expect, it, vi } from 'vitest';
import { A2uiChoicePickerComponent } from './choice-picker.component';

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
  const fixture = TestBed.createComponent(A2uiChoicePickerComponent);
  for (const [key, value] of Object.entries(inputs))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, set, host };
}

const options = [
  { label: 'Engineering', value: 'eng' },
  { label: 'Marketing', value: 'mkt' },
  { label: 'Design', value: 'dsn' },
];
const defaults = { options, value: ['eng'], _bindings: { value: '/team' } };

it('uses the option value as a missing label for display and filtering', () => {
  const { fixture, host } = mount({
    ...defaults,
    options: [{ label: '', value: 'Engineering' }, options[1]],
    filterable: true,
  });
  const filter = host.querySelector<HTMLInputElement>('input[type=text]')!;
  filter.value = 'eng';
  filter.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  expect(host.querySelector('label')?.textContent?.trim()).toBe('Engineering');
});

it('shows every option after a stream turns filtering off', () => {
  const { fixture, host } = mount({ ...defaults, filterable: true });
  const filter = host.querySelector<HTMLInputElement>('input[type=text]')!;
  filter.value = 'missing';
  filter.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  expect(host.querySelectorAll('input[type=radio]')).toHaveLength(0);
  expect(filter.getAttribute('aria-label')).toBe('Filter options');
  expect(host.querySelector('[role=status]')?.textContent).toContain('No options match');
  fixture.componentRef.setInput('filterable', false);
  fixture.detectChanges();
  expect(host.querySelector('input[type=text]')).toBeNull();
  expect(host.querySelectorAll('input[type=radio]')).toHaveLength(3);
});

it.each(['checkbox', 'chips'])(
  'writes %s selections once in option order even with a hidden selection',
  (displayStyle) => {
    const { fixture, host, set } = mount({
      ...defaults,
      value: ['dsn'],
      displayStyle,
      variant: 'multipleSelection',
      filterable: true,
      options: [...options, options[0]],
    });
    const filter = host.querySelector<HTMLInputElement>('input[type=text]')!;
    filter.value = 'Engineering';
    filter.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const controls = host.querySelectorAll<HTMLElement>('input[type=checkbox],button');
    expect(controls).toHaveLength(1);
    controls[0].click();
    expect(set).toHaveBeenCalledExactlyOnceWith('/team', ['eng', 'dsn']);
  }
);

it('keeps an existing selection while its option is still streaming', () => {
  const { host, set } = mount({
    ...defaults,
    variant: 'multipleSelection',
    value: ['pending'],
    displayStyle: 'chips',
  });
  host.querySelector('button')!.click();
  expect(set).toHaveBeenCalledExactlyOnceWith('/team', ['eng', 'pending']);
});

it('replaces the single selection with an array', () => {
  const { host, set } = mount(defaults);
  const radios = host.querySelectorAll<HTMLInputElement>('input[type=radio]');
  expect(radios).toHaveLength(3);
  expect(radios[0].checked).toBe(true);
  radios[1].click();
  expect(set).toHaveBeenCalledWith('/team', ['mkt']);
});

it('retains hidden selections when filtering and toggling checkboxes', () => {
  const { host, set, fixture } = mount({
    ...defaults,
    variant: 'multipleSelection',
    filterable: true,
  });
  const search = host.querySelector<HTMLInputElement>('input[type=text]')!;
  const filter = (value: string) => {
    search.value = value;
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    return host.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
  };
  expect(filter('ING')).toHaveLength(2);
  filter('Design')[0].click();
  expect(set).toHaveBeenCalledWith('/team', ['eng', 'dsn']);
  fixture.componentRef.setInput('value', ['eng', 'dsn']);
  expect(filter('none')).toHaveLength(0);
  const all = filter('');
  expect(all).toHaveLength(3);
  expect(all[2].checked).toBe(true);
  all[0].click();
  expect(set).toHaveBeenLastCalledWith('/team', ['dsn']);
});

it('toggles multi-select chips without duplicate values', () => {
  const { host, set } = mount({
    ...defaults,
    variant: 'multipleSelection',
    displayStyle: 'chips',
  });
  const buttons = host.querySelectorAll('button');
  expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
  buttons[0].click();
  buttons[1].click();
  expect(set.mock.calls).toEqual([
    ['/team', []],
    ['/team', ['eng', 'mkt']],
  ]);
});
