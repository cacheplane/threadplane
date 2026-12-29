import type { HTMLAttributes } from 'react';
import { Blocks } from 'lucide-react';
import { libraryMarks } from '../../landing/generative-ui/marks';
import { mdxHeadingComponents } from '../mdx/headings';

type Option = keyof typeof libraryMarks | 'tool';

const sections: Record<string, Option> = {
  'render-the-tool-result': 'tool',
  'follow-a-client-tool-call': 'tool',
  'intelligent-answer-ui': 'answer-ui',
  'try-intelligent-answer-ui': 'answer-ui',
  'google-a2ui': 'a2ui',
  'vercel-json-render': 'render',
};

export function QuickstartMark({ option }: { option: Option }) {
  return (
    <span className="qs-mark" aria-hidden="true">
      {option === 'tool' ? (
        <Blocks />
      ) : (
        <img src={libraryMarks[option]} alt="" width={32} height={32} />
      )}
    </span>
  );
}

// Keep the Markdown headings plain so the outline and search use the same IDs.
export function QuickstartHeading({
  children,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  const option = props.id && sections[props.id];
  return (
    <mdxHeadingComponents.h2 {...props}>
      {option && <QuickstartMark option={option} />}
      {children}
    </mdxHeadingComponents.h2>
  );
}
