import { codeToHtml } from 'shiki';
import { codeColorReplacements } from '@threadplane/cockpit-shell';

interface HighlightedCodeProps {
  code: string;
  lang?: string;
}

export async function HighlightedCode({ code, lang = 'typescript' }: HighlightedCodeProps) {
  const html = await codeToHtml(code.trim(), {
    lang,
    theme: 'tokyo-night',
    colorReplacements: codeColorReplacements,
  });

  return (
    <div
      className="shiki"
      data-ui="highlighted-code"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
