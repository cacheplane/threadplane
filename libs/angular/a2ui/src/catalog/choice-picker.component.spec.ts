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
