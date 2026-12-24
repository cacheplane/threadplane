import {
  LibraryLanding,
  type LibraryFeature,
} from '../../components/library/LibraryLanding';
import { RenderCodeShowcase } from '../../components/landing/render/RenderCodeShowcase';
import { createPageMetadata } from '../../lib/site-metadata';
import { SECTION_MEDIA } from '../../lib/section-media';
import { buildPanes } from '../../lib/build-panes';
import { getFormPolicy } from '../../lib/growth/form-policy';

const description = 'Build forms and dashboards with your own components. Explore json-render and A2UI examples in Angular and React.';

export const metadata = createPageMetadata({
  title: 'Generative UI with json-render and A2UI | Threadplane',
  description,
  pathname: '/render',
  type: 'website',
});

const FEATURES: LibraryFeature[] = [
  {
    id: 'schemas',
    title: 'A spec becomes a surface.',
    body: 'The agent emits structured JSON. Your application resolves the spec against a registry of components, so the result fits the interface around it.',
    points: [
      'Structured specifications across the boundary',
      'Components selected from your registry',
      'Design decisions owned by your team',
    ],
    illustration: 'components',
    takeaway: 'The agent assembles. Your components render.',
  },
  {
    id: 'state',
    title: 'More than a static card.',
    body: 'Connect rendered components to state and actions. Let a generated surface respond as the underlying data changes and people interact with it.',
    points: [
      'State bindings for the rendered surface',
      'Application-owned action handlers',
      'Composition with the rest of your UI',
    ],
    illustration: 'connections',
    takeaway: 'Structured output, connected to your application.',
  },
  {
    id: 'fallbacks',
    title: 'Plan for the unexpected.',
    body: 'Keep control when a spec arrives before a component is ready, or names something the registry cannot resolve. Handle those boundaries deliberately.',
    points: [
      'Registry boundaries you can inspect',
      'Framework-specific readiness and fallbacks',
      'Explicit integration and validation patterns',
    ],
    illustration: 'durable',
    takeaway: 'A clear boundary between a spec and your UI.',
  },
];

export default async function RenderPage() {
  const media = SECTION_MEDIA.libRender;
  const panes = await buildPanes(media, media.video?.url ?? '');
  return (
    <LibraryLanding
      name="Render"
      slug="render"
      headline="Turn agent output into interactive UI."
      description={description}
      reactDocs="/docs/react/render/getting-started/quickstart"
      reactExample="/docs/react/render/guides/specs"
      angularDocs="/docs/angular/render/getting-started/introduction"
      features={FEATURES}
      panes={panes}
      code={<RenderCodeShowcase showIntroduction={false} />}
      technicalNote={
        <>
          Does your agent send a complete spec or update a surface over time?
          Compare json-render and A2UI in{' '}
          <a href="/docs/angular/render/concepts/json-render-vs-a2ui" aria-label="json-render vs A2UI in Angular">Angular</a>
          {' '}or{' '}
          <a href="/docs/react/render/concepts/json-render-vs-a2ui" aria-label="json-render vs A2UI in React">React</a>.
        </>
      }
      demoHref="/docs/angular/render/guides/specs?mode=run"
      guideHref="/docs/angular/render/guides/registry"
      reactGuideHref="/docs/react/render/guides/registry"
      guideLabel="Explore the registry"
      paper="render"
      formPolicy={getFormPolicy()}
    />
  );
}
