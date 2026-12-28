import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';
import '../../styles/product-a2ui.css';

export const metadata = createPageMetadata({
  title: 'Google A2UI for Angular and React | Threadplane',
  description:
    'Try the A2UI 1.0 Basic and experimental Foundation catalogs. Compare the JSON for each component with its live Angular or React view.',
  pathname: '/a2ui',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="a2ui"
      title="Google A2UI"
      intro="Your agent sends A2UI JSON. Threadplane renders it with native Angular or React components."
      paper="render"
      bundle="a2ui"
      action="Build a surface"
      setup="Add A2UI to your app"
      prompt="Build a flight search with @threadplane/a2ui and the A2UI 1.0 Basic catalog. Pin the Threadplane packages to 0.5.0-rc.5. Use createA2uiRuntime and apply a createSurface message. Bind origin, destination and passenger count with @path. Handle bookingSubmit in send, validate the submitted values on the server and apply subsequent updates to the same runtime. Dispose it on unmount. Include a test that edits a field and verifies the action context."
    />
  );
}
