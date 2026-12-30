import { Component, input, signal } from '@angular/core';
import { createA2uiRuntime } from '@threadplane/a2ui';
import { A2uiSurfaceComponent } from '@threadplane/angular/a2ui';
import {
  defineAngularRegistry,
  injectRenderHost,
  RenderSpecComponent,
  signalStateStore,
} from '@threadplane/angular/render';
import { quieter, spec, surface } from './volume';

@Component({
  template: `
    <label
      >Volume
      <input
        #slider
        type="range"
        min="0"
        max="100"
        [value]="value()"
        (input)="write(slider.valueAsNumber)"
      />
    </label>
  `,
})
class Volume {
  readonly value = input(0);
  readonly bindings = input<Record<string, string>>({});
  private readonly host = injectRenderHost();

  write(value: number) {
    const path = this.bindings()['value'];
    if (path) this.host.set(path, value);
  }
}

@Component({
  selector: 'app-volume-spec',
  imports: [RenderSpecComponent],
  template: `
    <render-spec [spec]="spec" [registry]="registry" [store]="store" />
    <output>/volume = {{ store.get('/volume') }}</output>
    <button type="button" (click)="store.set('/volume', 25)">Set to 25</button>
  `,
})
export class VolumeSpec {
  readonly spec = spec;
  readonly registry = defineAngularRegistry({ Volume });
  readonly store = signalStateStore({ volume: 60 });
}

@Component({
  selector: 'app-volume-surface',
  imports: [A2uiSurfaceComponent],
  template: `
    <a2ui-surface [runtime]="runtime" surfaceId="player" />
    <output>/volume = {{ level() }}</output>
    <button type="button" (click)="runtime.apply(quieter)">Set to 25</button>
  `,
})
export class VolumeSurface {
  readonly runtime = createA2uiRuntime();
  readonly quieter = quieter;
  readonly level = signal(0);

  constructor() {
    this.runtime.subscribe(() => {
      this.level.set(Number(this.runtime.model('player')?.['volume']));
    });
    this.runtime.apply(surface);
  }

  ngOnDestroy() {
    this.runtime.dispose();
  }
}
