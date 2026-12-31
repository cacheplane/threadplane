import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { galleryDirectory } from '../../lib/docs-config';
import galleries from '../../lib/docs-galleries.json';
import { Container } from '../../components/ui/Container';
import { AngularMark, ReactMark } from '../../components/ui/FrameworkMarks';
import { ExampleLink } from '../../components/docs/FrameworkDocsLink';
import { BuildTasks } from '../../components/docs/entry/BuildTasks';
import { AdapterInstall } from '../../components/docs/entry/AdapterInstall';
import { WebsiteWorkspace } from '../../components/workspace/WebsiteWorkspace';
import { getWebsiteWorkspacePage } from '../../lib/workspace-page';
import { DocsSearchFooter } from '../../components/docs/DocsSearchFooter';
import { createPageMetadata } from '../../lib/site-metadata';
import '../../styles/docs-entry.css';
import '../../styles/docs-tasks.css';

export const metadata = createPageMetadata({
  title: 'Documentation — Threadplane',
  description:
    'Build your first chat in Angular or React. Connect an agent, render interactive answers and pick up a saved conversation.',
  pathname: '/docs',
  type: 'website',
});

const frameworks = [
  { id: 'angular', name: 'Angular', Mark: AngularMark },
  { id: 'react', name: 'React', Mark: ReactMark },
] as const;

const adapters = [
  { id: 'langgraph', name: 'LangGraph', logo: '/logos/langgraph.svg' },
  { id: 'ag-ui', name: 'AG-UI', logo: '/logos/ag-ui.svg' },
] as const;

const surfaces = [
  { id: 'a2ui', name: 'A2UI', logo: '/logos/providers/google.svg' },
  { id: 'render', name: 'json-render', logo: '/logos/surface/vercel.svg' },
] as const;

function Topic({ name, logo }: { name: string; logo: string }) {
  return (
    <h3 className="docs-index-card-title">
      <img src={logo} width={24} height={24} alt="" />
      {name}
    </h3>
  );
}

function GuideIndex() {
  return (
    <nav className="docs-guide-index" aria-label="Guides by library">
      <section aria-labelledby="chat-heading">
        <header>
          <h2 id="chat-heading">Chat UI</h2>
          <Link href={galleries.chat.path}>
            Browse the Chat component gallery <ArrowRight aria-hidden="true" />
          </Link>
        </header>
        {frameworks.map(({ id, name, Mark }) => (
          <div className="docs-guide-row" key={id}>
            <h3 className="docs-index-card-title">
              <Mark />
              {name}
            </h3>
            <div className="docs-guide-links">
              <Link href={`/docs/${id}/getting-started/quickstart`}>
                Start with {name}
              </Link>
              <Link
                href={`/docs/${id}/chat/getting-started/quickstart`}
                aria-label={`Chat with LangGraph in ${name}`}
              >
                Chat with LangGraph
              </Link>
              <Link
                href={`/docs/${id}/chat/getting-started/introduction`}
                aria-label={`Overview of ${name} chat`}
              >
                Overview
              </Link>
            </div>
          </div>
        ))}
      </section>

      <section aria-labelledby="backend-heading">
        <header>
          <h2 id="backend-heading">Pick your backend</h2>
          <Link href="/docs/choosing-an-adapter">
            Compare adapters <ArrowRight aria-hidden="true" />
          </Link>
        </header>
        {adapters.map(({ id, name, logo }) => (
          <div className="docs-guide-row" key={id}>
            <Topic name={name} logo={logo} />
            <div className="docs-guide-links">
              {frameworks.map((framework) => (
                <Link
                  key={framework.id}
                  href={`/docs/${framework.id}/${id}/getting-started/quickstart`}
                  aria-label={`${framework.name} quickstart for ${name}`}
                >
                  {framework.name} quickstart
                </Link>
              ))}
            </div>
            <AdapterInstall adapter={id} name={name} />
          </div>
        ))}
      </section>

      <section aria-labelledby="genui-heading">
        <header>
          <h2 id="genui-heading">Generative UI</h2>
          <Link href={galleryDirectory.href}>
            Browse galleries <ArrowRight aria-hidden="true" />
          </Link>
        </header>
        <div className="docs-guide-row">
          <Topic name="Intelligent Answer UI" logo="/brand/logo-180.png" />
          <div className="docs-guide-links">
            {frameworks.map(({ id, name }) => (
              <Link
                key={id}
                href={`/docs/${id}/answer-ui/getting-started/introduction`}
                aria-label={`${name} guide to Answer UI`}
              >
                {name} guide
              </Link>
            ))}
            <ExampleLink
              href="/docs/angular/render/guides/answer-ui?mode=run"
              reactHref="/docs/react/render/guides/answer-ui?mode=run"
            >
              Run the example
            </ExampleLink>
          </div>
        </div>
        {surfaces.map(({ id, name, logo }) => (
          <div className="docs-guide-row" key={id}>
            <Topic name={name} logo={logo} />
            <div className="docs-guide-links">
              <Link
                href={`/docs/angular/${id}/getting-started/introduction`}
                aria-label={`Angular guide to ${name}`}
              >
                Angular guide
              </Link>
              <Link
                href={`/docs/react/${id}/getting-started/quickstart`}
                aria-label={`React guide to ${name}`}
              >
                React guide
              </Link>
              <Link href={galleries[id].path}>{name} component gallery</Link>
            </div>
          </div>
        ))}
        <Link href="/blog/json-render-vs-a2ui-choosing">
          Compare approaches to A2UI and json-render{' '}
          <ArrowRight aria-hidden="true" />
        </Link>
      </section>

      <section aria-labelledby="further-heading">
        <h2 id="further-heading">More guides</h2>
        <div className="docs-guide-links">
          <ExampleLink
            href="/docs/angular/runtimes/getting-started/introduction"
            reactHref="/docs/react/runtimes/mastra/overview"
          >
            Agent runtimes
          </ExampleLink>
          <ExampleLink
            href="/docs/angular/deep-agents/getting-started/introduction"
            reactHref="/docs/react/deep-agents/capabilities/planning"
          >
            Deep Agents
          </ExampleLink>
          <Link href="/docs/shared/middleware/getting-started/introduction">
            Backend middleware
          </Link>
          <Link href="/docs/api">API reference</Link>
        </div>
      </section>
    </nav>
  );
}

export default async function DocsLandingPage() {
  const workspace = await getWebsiteWorkspacePage({
    docsPath: '/docs',
    title: 'Documentation',
  });
  const docsSlot = (
    <div className="docs-workspace-article docs-index-body docs-entry-page docs-hub">
      <Container>
        <h1 id="docs-heading">What would you like to build?</h1>
        <BuildTasks />
        <GuideIndex />
      </Container>
      <DocsSearchFooter />
    </div>
  );
  return (
    <WebsiteWorkspace
      {...workspace}
      routePath="/docs"
      docsSlot={docsSlot}
      contextTrail={[{ label: 'Docs' }]}
      docsContext={{
        scope: 'shared',
        currentPath: '/docs',
        activeLibrary: null,
        activeSection: '',
        activeSlug: '',
      }}
    />
  );
}
