import { Suspense, type ReactNode } from 'react';
import { MDXRemote } from 'next-mdx-remote/rsc';
import { Callout } from './mdx/Callout';
import { CalloutAction, CalloutActions } from './mdx/CalloutActions';
import { Steps, Step } from './mdx/Steps';
import { Tabs, Tab } from './mdx/Tabs';
import { Card, CardGroup } from './mdx/Card';
import { CodeGroup } from './mdx/CodeGroup';
import { Pre } from './mdx/CodeBlock';
import { FeatureChips } from './mdx/FeatureChips';
import { mdxHeadingComponents } from './mdx/headings';
import { DocsDemoVideo } from './DocsDemoVideo';
import { LearningWorkbenchEmbed } from '../workbench/LearningWorkbenchEmbed';
import { WorkbenchOpen } from '../workbench/WorkbenchLauncher';
import { WorkbenchExercise } from '../workbench/WorkbenchExercises';
import { QuickstartChat } from './quickstart/QuickstartChat';
import { ChatOverview, ChatPrompts, ChatReleaseDemo, LocalChatExample } from './chat/ChatOverview';
import { ChatInstall, InstallChatPreview } from './chat/ChatInstall';
import { ChatThreadReplay } from './chat/ChatThreadReplay';
import { ChatLayouts, LayoutPreview } from './chat/ChatLayouts';
import { ChatLayoutDemo } from './chat/ChatLayoutDemo';
import { ChatGuideDemo } from './chat/ChatGuideDemo';
import { ChatGuideFigure, type ChatGuideExample } from './chat/ChatGuideFigure';
import { getChatGuide } from '../../lib/chat-guides';
import { QuickstartHeading, QuickstartMark } from './quickstart/QuickstartMark';
import { QuickstartAnswer, QuickstartRecording } from './quickstart/QuickstartMedia';
import { AdapterHeading, AdapterName, AdapterPicker, AdapterSetup } from './adapter/AdapterGuide';
import { AdapterTable, AdapterTableCell, AdapterTableHead } from './adapter/AdapterComparison';
import { TurnReplay } from './quickstart/TurnReplay';
import {
  StackDiagram,
  HumanApprovalFlow,
  AgUiArchitecturePipeline,
  AgUiInterruptSequence,
  AgUiSubagentFlow,
  ToolViewFlow,
  RenderEventFlow,
  CheckpointHistory,
  LiveEvaluationFlow,
  A2uiMessageFlow,
  AnswerMessageFlow,
  RenderHowItFits,
  RenderVsA2ui,
  MiddlewareHowItFits,
  ConversationArchitecture,
  TurnSequence,
  RunState,
  ToolFlow,
  PersistenceModel,
} from './diagrams';
import { mdxCompileComponents, mdxCompileOptions } from './mdx-options';
import { createExampleCode } from './mdx/ExampleCode';
import { StreamedFragmentScroll } from './StreamedFragmentScroll';
import type { ExampleCodeContext } from '../../lib/example-code';
import { blogMdxComponents } from '../blog/blog-mdx-components';

/**
 * Intrinsic size of each SVG diagram in `public/blog/diagrams`.
 *
 * Markdown image syntax carries no dimensions and MDX gives us no build step
 * that could measure the file, so the sizes live here. They only need to be
 * right enough to reserve the correct box before the file loads; the rendered
 * size comes from the SVG itself.
 */
const DIAGRAM_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '/blog/diagrams/ag-ui-event-flow.svg': { width: 700, height: 690 },
  '/blog/diagrams/langgraph-threads-and-runs.svg': { width: 700, height: 560 },
  '/blog/diagrams/agent-contract-boundary.svg': { width: 700, height: 700 },
};

const mdxComponents = {
  Callout,
  CalloutActions,
  CalloutAction,
  Steps,
  Step,
  Tabs,
  Tab,
  Card,
  CardGroup,
  CodeGroup,
  DocsDemoVideo,
  LearningWorkbench: LearningWorkbenchEmbed,
  StackDiagram,
  HumanApprovalFlow,
  AgUiArchitecturePipeline,
  AgUiInterruptSequence,
  AgUiSubagentFlow,
  ToolViewFlow,
  RenderEventFlow,
  CheckpointHistory,
  LiveEvaluationFlow,
  A2uiMessageFlow,
  AnswerMessageFlow,
  RenderHowItFits,
  RenderVsA2ui,
  MiddlewareHowItFits,
  ConversationArchitecture,
  TurnSequence,
  RunState,
  ToolFlow,
  PersistenceModel,
  FeatureChips,
  ...mdxCompileComponents,
  pre: Pre,
  // GFM emits a disabled checkbox followed by the task text as siblings.
  li: ({ children, className, ...rest }: React.LiHTMLAttributes<HTMLLIElement>) => (
    <li {...rest} className={className}>
      {className?.split(' ').includes('task-list-item') ? <label>{children}</label> : children}
    </li>
  ),
  // Explicit width/height let the browser reserve the box before the file
  // loads, which keeps layout shift at zero. Presentation stays in global.css
  // so it cannot silently override the shared bare-image rule, and so an
  // author-supplied `style` on a future image still wins.
  img: ({ width, height, alt, src, className, ...rest }: React.ImgHTMLAttributes<HTMLImageElement>) => {
    const diagram = typeof src === 'string' ? DIAGRAM_DIMENSIONS[src] : undefined;
    return (
      <img
        {...rest}
        src={src}
        alt={alt ?? ''}
        width={width ?? diagram?.width}
        height={height ?? diagram?.height}
        className={[className, diagram ? 'docs-diagram' : undefined].filter(Boolean).join(' ') || undefined}
        loading="lazy"
        decoding="async"
      />
    );
  },
  table: ({
    children,
    'data-scroll-label': scrollLabel,
    ...rest
  }: React.HTMLAttributes<HTMLTableElement> & { 'data-scroll-label'?: string }) =>
    // A reference table renders as entries at every width (docs.css), so it
    // never scrolls and must not be announced or tabbed to as a scroller.
    (rest as Record<string, unknown>)['data-shape'] === 'reference' ? (
      <div className="docs-table-scroll">
        <table {...rest}>{children}</table>
      </div>
    ) : (
      // tabIndex + role: a scrollable region must be keyboard-reachable
      // (WCAG 2.1.1) — without it, keyboard users can never see the clipped
      // columns the scroller hides.
      <div className="docs-table-scroll" tabIndex={0} role="region" aria-label={scrollLabel ?? 'Table, scrolls horizontally'}>
        <table {...rest}>{children}</table>
      </div>
    ),
  ...mdxHeadingComponents,
};

interface MdxRendererProps {
  source: string;
  /** Present on docs pages that embed a runnable example; null elsewhere. */
  exampleCode?: ExampleCodeContext | null;
  /** Route of the page being rendered, so a docs-only failure can name it. */
  docsPath?: string;
  /** `blog` adds the blog-only components (figures, code chrome) over the docs set. */
  variant?: 'docs' | 'blog';
}

export function MdxRenderer({
  source,
  exampleCode = null,
  docsPath,
  variant = 'docs',
}: MdxRendererProps) {
  const guide = docsPath && getChatGuide(docsPath);
  const layouts = docsPath?.endsWith('/chat/guides/layout-modes');
  const framework = docsPath?.startsWith('/docs/react/') ? 'react' : 'angular';
  const isQuickstart =
    docsPath === '/docs/angular/getting-started/quickstart' ||
    docsPath === '/docs/react/getting-started/quickstart';
  const content = (
    <MDXRemote
      source={source}
      components={{
        ...mdxComponents,
        ...(guide && guide.group === 'migrations'
          ? {
              input: (props: React.InputHTMLAttributes<HTMLInputElement>) =>
                props.type === 'checkbox' ? (
                  <input type="checkbox" defaultChecked={props.checked} />
                ) : (
                  <input {...props} />
                ),
            }
          : {}),
        ...(layouts ? { ChatLayoutDemo, LayoutPreview } : {}),
        ...(guide || layouts
          ? {
              ChatGuideFigure: ({ example }: { example: ChatGuideExample }) => (
                <ChatGuideFigure framework={framework} example={example} />
              ),
            }
          : {}),
        ...(guide
          ? {
              ChatGuideDemo: (props: { children?: ReactNode; decision?: boolean }) => (
                <ChatGuideDemo
                  key={docsPath}
                  {...props}
                  framework={framework}
                  guide={guide}
                />
              ),
            }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/introduction')
          ? { ChatOverview, ChatLayouts, h2: QuickstartHeading }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/quickstart')
          ? { ChatThreadReplay }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/installation')
          ? { ChatInstall, InstallChatPreview, QuickstartRecording }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/changelog') ||
        docsPath?.endsWith('/render/guides/answer-ui')
          ? { ChatReleaseDemo }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/try-without-a-backend')
          ? { LocalChatExample }
          : {}),
        ...(docsPath?.endsWith('/chat/getting-started/coding-agents')
          ? {
              ChatPrompts,
              pre: (props: React.ComponentProps<typeof Pre>) => (
                <Pre {...props} prompt={props['data-language'] === 'text'} />
              ),
            }
          : {}),
        ...(docsPath === '/docs/choosing-an-adapter'
          ? {
              h2: AdapterHeading,
              AdapterName,
              AdapterPicker,
              AdapterSetup,
              table: AdapterTable,
              th: AdapterTableHead,
              td: AdapterTableCell,
              QuickstartRecording,
            }
          : {}),
        ...(docsPath?.endsWith('/getting-started/workbench') ? {
          h2: QuickstartHeading,
          WorkbenchOpen,
          WorkbenchExercise,
        } : {}),
        ...(isQuickstart
          ? {
              h2: QuickstartHeading,
              QuickstartMark,
              QuickstartChat,
              TurnReplay,
              QuickstartAnswer,
              QuickstartRecording,
            }
          : {}),
        ...(variant === 'blog' ? blogMdxComponents : {}),
        ExampleCode: createExampleCode(exampleCode, docsPath),
      }}
      options={mdxCompileOptions}
    />
  );

  // Development only: works around a React hydration bug (react/react#37584).
  // Flight splits a large element, such as a highlighted <code>, into deferred
  // rows, and `next dev` streams them while React is already hydrating. A host
  // element that suspends on one after claiming its DOM node is replayed
  // without rewinding the hydration cursor, so it is claimed against its own
  // first child and hydration fails on an identical tree. Inside a boundary
  // the suspension unwinds and the boundary retries from its own start.
  //
  // The boundary makes the article stream after the shell, so a fragment
  // scroll on a hard load can miss its heading; `StreamedFragmentScroll`
  // re-applies it. Production keeps the article inline: its prerender ships
  // every row before hydration starts, so the bug does not occur there.
  return (
    <div className="docs-prose">
      {process.env.NODE_ENV === 'development' ? (
        <Suspense>
          {content}
          <StreamedFragmentScroll />
        </Suspense>
      ) : (
        content
      )}
    </div>
  );
}
