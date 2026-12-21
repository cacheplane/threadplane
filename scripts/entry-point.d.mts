/**
 * Whether the module at `moduleUrl` is the script Node was started with.
 * Call it as `isEntryPoint(import.meta.url)`. See entry-point.mjs.
 */
export function isEntryPoint(moduleUrl: string, entryPath?: string): boolean;
