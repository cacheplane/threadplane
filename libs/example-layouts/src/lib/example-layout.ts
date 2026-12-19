import { computed, Directive, input, signal } from '@angular/core';
import { exampleInfo, type ExampleKey } from './example-info';
import { installExampleViewport } from './example-viewport';

@Directive()
export abstract class ExampleLayout {
  readonly example = input<ExampleKey>();
  readonly title = input('');
  readonly description = input('');
  readonly inspectorProgress = input('');
  protected readonly info = computed(() => exampleInfo(this.example()));

  // Resizing a dock must not overwrite the selection in the other layout.
  protected readonly collapsed = signal(false);
  protected readonly showPanel = signal(false);

  constructor() {
    installExampleViewport();
  }
}
