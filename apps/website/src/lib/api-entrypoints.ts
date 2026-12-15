import apiEntrypoints from '../../content/api/entrypoints.json';
import type { ApiEntrypoint } from './api-reference-model';

/**
 * Every generated import path, from the manifest the docs bundle already
 * carries for search and navigation. Browser-safe.
 */
export const allApiEntrypoints = apiEntrypoints as ApiEntrypoint[];

/**
 * The import paths a page names. A page sends ids, or nothing for all of
 * them, instead of repeating records the browser already holds.
 */
export function resolveApiEntrypoints(
  entrypoints?: readonly (ApiEntrypoint | string)[]
): ApiEntrypoint[] {
  if (!entrypoints) return allApiEntrypoints;
  return entrypoints.map((entry) => {
    if (typeof entry !== 'string') return entry;
    const found = allApiEntrypoints.find((candidate) => candidate.id === entry);
    if (!found) throw new Error(`Unknown API import path: ${entry}`);
    return found;
  });
}
