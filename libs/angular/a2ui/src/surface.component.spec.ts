import { TestBed } from '@angular/core/testing';
import { A2uiSurfaceComponent } from './surface.component';
import { basicCatalogId } from '@threadplane/a2ui';
import { it, expect } from 'vitest';
import { createA2uiSurfaceStore } from './surface-store';
const surfaceId = 's';
const create = {
  version: '1.0',
  createSurface: {
    surfaceId,
    catalogId: basicCatalogId,
    components: [
      { id: 'root', component: 'Text', text: { '@path': '/title' } },
    ],
    dataModel: { title: 'Booking' },
  },
};
it('renders a live runtime by ID and releases it on delete', async () => {
  const store = createA2uiSurfaceStore();
  store.apply(create);
  const ui = TestBed.createComponent(A2uiSurfaceComponent);
  ui.componentRef.setInput('runtime', store.runtime);
  ui.componentRef.setInput('surfaceId', surfaceId);
  ui.detectChanges();
  await ui.whenStable();
  expect(ui.nativeElement.textContent).toContain('Booking');
  store.apply({ version: '1.0', deleteSurface: { surfaceId } });
  ui.detectChanges();
  await ui.whenStable();
  expect(ui.nativeElement.textContent).not.toContain('Booking');
  ui.destroy();
  store.dispose();
});
