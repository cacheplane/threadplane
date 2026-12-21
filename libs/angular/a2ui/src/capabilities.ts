import {
  createA2uiRuntime,
  type RuntimeOptions,
  type Capabilities,
} from '@threadplane/a2ui';
/** Advertise the catalogs that this renderer has explicitly enabled. */
export function a2uiRendererCapabilities(extension?: {
  runtime: RuntimeOptions;
}): Capabilities {
  const runtime = createA2uiRuntime(extension?.runtime);
  const capabilities = runtime.capabilities;
  runtime.dispose();
  return capabilities;
}
