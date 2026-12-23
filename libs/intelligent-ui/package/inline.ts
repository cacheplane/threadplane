// A single, independently loadable module keeps the fallback off the normal
// startup path. Worker bundlers can copy it as an asset without code splitting.
export async function inlineVariant() {
  const fallback = new URL('./chunks/fallback.js', import.meta.url);
  const mod: typeof import('@jitl/quickjs-singlefile-browser-release-sync') =
    await import(/* @vite-ignore */ fallback.href);
  return mod.default;
}
