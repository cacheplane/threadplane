// Chat loads the renderer and its binding normalization together on demand.
//
// A deferred import keeps every export of its target module, so loading
// `@threadplane/angular/render` itself would keep `RenderSpecComponent`'s
// bridge and, with it, telemetry's development runtime in every chat app's
// initial bundle, including apps that never render a spec.
export { ɵRenderSpecCore } from '@threadplane/angular/render';
export { ɵNormalizeJsonRenderSpecPipe } from './normalize-json-render-spec';
