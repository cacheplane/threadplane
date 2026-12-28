import { ProductPage } from '../../components/library/ProductPage';
import { createPageMetadata } from '../../lib/site-metadata';
import '../../styles/product-render.css';

export const metadata = createPageMetadata({
  title: 'Vercel json-render for Angular and React | Threadplane',
  description:
    'Build forms and dashboards with Vercel json-render in Angular and React. Explore live examples of component registries, bindings and actions.',
  pathname: '/render',
  type: 'website',
});

export default function Page() {
  return (
    <ProductPage
      slug="render"
      title="Vercel json-render"
      intro="Your agent sends a JSON spec. Your Angular or React components render it and handle the interactions."
      paper="render"
      bundle="render"
      action="Get started"
      setup="Start with json-render"
      prompt="Use the Threadplane render entry point to build a booking card from a Vercel json-render spec. Register Card, Stepper, and StatCard in the host. Seed spec.state.nights with 3, bind the stepper with $bindState at /nights, and pass $state from that path to a host-provided $computed function named totalPrice. Charge €180 per night. Verify the total changes from €540 to €720 when I add one night."
    />
  );
}
