import {
  createPartialMarkdownParser,
  type PartialMarkdownParser,
} from '@cacheplane/partial-markdown';
import { createOwner } from '../document/create-owner.js';
import { createParserText } from './parser-text.js';
import { createProjection } from './projection.js';
import type {
  Markdown,
  MarkdownDocument,
  MarkdownOptions,
  MarkdownSnapshot,
} from './types.js';

/** Create an owned incremental Markdown document. */
export function createMarkdown(
  initial: MarkdownDocument,
  options: MarkdownOptions = {}
): Markdown {
  return createMarkdownOwner(initial, options, {
    createParser: createPartialMarkdownParser,
    createProjection,
  });
}

/** @internal Narrow lifecycle/failure seam; not exported from the feature entry. */
export function createMarkdownOwner(
  initial: MarkdownDocument,
  options: MarkdownOptions,
  work: {
    createParser: () => Pick<PartialMarkdownParser, 'push' | 'finish' | 'root'>;
    createProjection: typeof createProjection;
  }
): Markdown {
  return createOwner('Markdown', initial, options.violationPolicy, {
    prepare({ content, phase }) {
      const parser = work.createParser(),
        read = createParserText(),
        project = work.createProjection();
      parser.push(read(content));
      if (phase === 'complete') parser.finish();
      return { parser, read, project };
    },
    append({ parser, read }, suffix, finish) {
      if (suffix) parser.push(read(suffix));
      if (finish) parser.finish();
    },
    read: (document, { parser, project }): MarkdownSnapshot => ({
      document,
      root: project(parser.root),
    }),
  });
}
