import type {
  basicCatalogId,
  RuntimeOptions,
  Capabilities,
} from '@threadplane/a2ui';

// Keep this identifier type-checked without a static import of the protocol engine.
const basic: typeof basicCatalogId =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

/** Advertise the catalogs that this renderer has explicitly enabled. */
export function a2uiRendererCapabilities(extension?: {
  runtime: RuntimeOptions;
}): Capabilities {
  // Negotiation runs before the first message. Leave schema compilation
  // and function registration to the runtime when the surface is rendered.
  const ids = new Set<string>([basic]);
  for (const catalog of extension?.runtime.catalogs ?? []) {
    const id = catalog['catalogId'];
    if (
      typeof id !== 'string' ||
      !id ||
      ids.has(id) ||
      catalog['protocolVersion'] !== '1.0'
    )
      throw Error('Expected a unique 1.0 catalog');
    ids.add(id);
  }
  return { '1.0': { supportedCatalogIds: [...ids] } };
}
