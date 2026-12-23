import { createA2uiRuntime } from '@threadplane/a2ui';
import { createA2uiSurfaces } from '@threadplane/content/a2ui';
import { createRenderState } from '@threadplane/content/render-state';
import { A2uiSurface, A2uiMessageSurfaces, a2uiBasicCatalog } from './index.js';
import { RenderSpec } from '../render/index.js';
import type { MessageGenerativeUi } from '../chat/index.js';
import { experimentalFoundation } from './foundation/index.js';
const extension = experimentalFoundation();
const runtime = createA2uiRuntime(extension.runtime);
<A2uiSurface runtime={runtime} surfaceId="s" catalogs={extension.catalogs} />;
<A2uiMessageSurfaces
  content={{ source: '', streaming: false }}
  {...extension}
/>;
const surfaces = createA2uiSurfaces();
<A2uiSurface
  surface={surfaces.getSnapshot().surfaces[0]}
  surfaces={surfaces}
  onAction={(frame) => frame.action.name}
/>;
// @ts-expect-error runtime requires a surface id
<A2uiSurface runtime={runtime} />;
// @ts-expect-error a surface must be selected
<A2uiSurface />;
// @ts-expect-error renderer functions must be explicitly registered in the runtime
<A2uiSurface surface={surfaces.getSnapshot().surfaces[0]} functions={{}} />;

// The basic catalog is also a registry for a JSON Render spec: with a store,
// its inputs write through the view's `set`.
<RenderSpec
  spec={null}
  registry={a2uiBasicCatalog()}
  store={createRenderState({ note: '' })}
/>;
const transcript: MessageGenerativeUi = {
  registry: a2uiBasicCatalog(),
  handlers: {},
};
void transcript;
// @ts-expect-error a tree is given read-only state or a writable store, not both
<RenderSpec spec={null} registry={a2uiBasicCatalog()} state={{}} store={createRenderState()} />;
