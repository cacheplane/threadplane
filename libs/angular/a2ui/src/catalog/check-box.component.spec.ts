import { TestBed } from '@angular/core/testing';
import { RENDER_HOST } from '@threadplane/angular/render';
import { expect, it, vi } from 'vitest';
import { A2uiCheckBoxComponent } from './check-box.component';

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
  const fixture = TestBed.createComponent(A2uiCheckBoxComponent);
  for (const [key, value] of Object.entries(inputs))
    fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, set, host };
}

it('writes booleans on label activation and stops when the binding is removed', () => {
  const { fixture, set, host } = mount({
    label: 'Accept',
    _bindings: { value: '/agreed' },
  });
  const label = host.querySelector('label')!;
  label.click();
  label.click();
  expect(set.mock.calls).toEqual([
    ['/agreed', true],
    ['/agreed', false],
  ]);
  fixture.componentRef.setInput('_bindings', {});
  fixture.detectChanges();
  label.click();
  expect(set).toHaveBeenCalledTimes(2);
});
