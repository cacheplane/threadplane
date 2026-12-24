import url from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
export const wasmUrl = url;
export const compactUrl = new URL('../dist/quickjs-8m.wasm', import.meta.url)
  .href;
