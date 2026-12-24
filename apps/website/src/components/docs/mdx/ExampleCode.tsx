import { MDXRemote } from 'next-mdx-remote/rsc';
import {
  ExampleCodeError,
  exampleLanguage,
  exampleTitle,
  fenceFor,
  resolveExampleFile,
  sliceRegion,
  type ExampleCodeContext,
} from '../../../lib/example-code';
import { mdxCompileComponents, mdxCompileOptions } from '../mdx-options';
import { Pre } from './CodeBlock';
import { PackedExample } from './PackedCodeLines';

export interface ExampleCodeProps {
  /** Basename or repo-relative path of one of the page's example files. */
  file: string;
  /** Name of a `#region` / `#endregion` pair inside that file. */
  region?: string;
  /** Title bar text; defaults to the file's basename. */
  title?: string;
}

/**
 * Reuse the Code tab's packed object for a complete file. React can then
 * send it once for both views. Regions and files without a matching packed
 * representation still use the page's MDX fence pipeline.
 */
export function createExampleCode(
  context: ExampleCodeContext | null,
  pageDocsPath?: string
) {
  return function ExampleCode({ file, region, title }: ExampleCodeProps) {
    if (!context) {
      // There is no context to name the page, so the caller's route does it:
      // a build failure that says only "some page" is not actionable.
      throw new ExampleCodeError(
        `${
          pageDocsPath ?? 'this page'
        }: <ExampleCode file="${file}"> is only valid on a docs page with a mapped example`
      );
    }
    const path = resolveExampleFile(file, context);
    const source = context.sources[path];
    const code = region ? sliceRegion(source, region, path) : source;
    const heading = title ?? exampleTitle(path);
    const packed = context.codeFiles?.[path];

    return (
      <div
        className="mdx-example-code"
        data-example-file={path}
        data-example-region={region}
        role="group"
        aria-label={heading}
      >
        <div className="mdx-example-code-title">{heading}</div>
        {!region && typeof packed === 'object' && packed.text === code ? (
          <PackedExample file={packed} language={exampleLanguage(path)} />
        ) : (
          <MDXRemote
            source={fenceFor(code, path)}
            components={{ ...mdxCompileComponents, pre: Pre }}
            options={mdxCompileOptions}
          />
        )}
      </div>
    );
  };
}
