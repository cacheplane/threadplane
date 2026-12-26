import { atomBootstrap } from './atom-runtime';
import { guestWork } from './guest-work';
import { partGuests, type PartTag } from './parts';
import { hookBootstrap, selectiveBootstrap } from './selective';

/** A tag's own code, called with the helpers of the JSX runtime that the tags share. */
const given = (text: string) =>
  `(word,list,color)=>{"use strict";return ${text}}`;

/**
 * All the code that a guest evaluates besides the program itself. Each text is
 * one expression. Only the worker and the command line import this module, so
 * nothing of it belongs in what a page downloads for itself. The package build
 * puts a minified copy in its place: see `package/minify-text.mts`.
 */
export const guest = {
  work: guestWork,
  atoms: atomBootstrap,
  selective: selectiveBootstrap,
  hooks: hookBootstrap,
  /** By tag. A guest evaluates one when its program first draws that tag. */
  parts: Object.fromEntries(
    Object.entries(partGuests).map(([tag, text]) => [tag, given(text)])
  ) as Record<PartTag, string>,
};
