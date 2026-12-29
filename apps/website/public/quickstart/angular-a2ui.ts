import { Component } from '@angular/core';
import { basicCatalogId, createA2uiRuntime } from '@threadplane/a2ui/v1';
import { A2uiV1SurfaceComponent } from '@threadplane/angular/a2ui/v1';

const visit = {
  version: '1.0',
  createSurface: {
    surfaceId: 'visit',
    catalogId: basicCatalogId,
    dataModel: { time: ['10:00 AM'] },
    components: [{
      id: 'root', component: 'ChoicePicker', displayStyle: 'chips',
      label: 'When should we visit Powell’s Books?',
      options: ['9:30 AM', '10:00 AM', '10:30 AM'].map(value => ({ label: value, value })),
      value: { '@path': '/time' },
    }],
  },
};

@Component({
  selector: 'app-root',
  imports: [A2uiV1SurfaceComponent],
  template: `<a2ui-v1-surface [runtime]="runtime" surfaceId="visit" />`,
})
export class App {
  readonly runtime = createA2uiRuntime();

  constructor() {
    this.runtime.apply(visit);
  }

  ngOnDestroy() { this.runtime.dispose(); }
}
