import type { HTMLAttributes, ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AngularMark, ReactMark } from '../../ui/FrameworkMarks';
import { mdxHeadingComponents } from '../mdx/headings';

type Adapter = 'ag-ui' | 'langgraph';

const names = { 'ag-ui': 'AG-UI', langgraph: 'LangGraph' };

export function AdapterHeading({
  children,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  const Mark =
    props.id === 'connect-an-angular-app'
      ? AngularMark
      : props.id === 'connect-a-react-app'
      ? ReactMark
      : null;
  return (
    <mdxHeadingComponents.h2 {...props}>
      {Mark && (
        <span className="qs-mark" aria-hidden="true">
          <Mark />
        </span>
      )}
      {props.id === 'ag-ui-providers' && (
        <span id="measured-runtime-support" aria-hidden="true" />
      )}
      {children}
    </mdxHeadingComponents.h2>
  );
}

export function AdapterName({ adapter }: { adapter: Adapter }) {
  return (
    <span className="ad-name">
      <img alt="" src={`/logos/${adapter}.svg`} width="28" height="28" />
      {names[adapter]}
    </span>
  );
}

// Keep both snippets in the MDX and make the choice work before hydration.
export function AdapterPicker({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="ad-picker">
        <fieldset>
          <legend>Which API do you call?</legend>
          <label id="ag-ui-adapter">
            <input
              type="radio"
              name="adapter"
              value="ag-ui"
              defaultChecked
              aria-controls="ag-ui-setup ag-ui-start"
            />
            <AdapterName adapter="ag-ui" />
            <span>You post to one URL and get a stream of AG-UI events.</span>
          </label>
          <label id="langgraph-adapter">
            <input
              type="radio"
              name="adapter"
              value="langgraph"
              aria-controls="langgraph-setup langgraph-start"
            />
            <AdapterName adapter="langgraph" />
            <span>
              You have a LangGraph deployment URL and a graph or assistant ID.
            </span>
          </label>
        </fieldset>
        {children}
      </div>
      <AdapterQuickstarts adapter="ag-ui" />
      <AdapterQuickstarts adapter="langgraph" />
    </>
  );
}

export function AdapterSetup({
  adapter,
  children,
}: {
  adapter: Adapter;
  children: ReactNode;
}) {
  return (
    <div
      className="ad-setup"
      id={`${adapter}-setup`}
      aria-label={`${names[adapter]} setup`}
      role="group"
    >
      <div className="ad-snippets">{children}</div>
    </div>
  );
}

function AdapterQuickstarts({ adapter }: { adapter: Adapter }) {
  return (
    <section
      className="ad-start"
      id={`${adapter}-start`}
      aria-label={`${names[adapter]} quickstarts`}
    >
      <strong>{names[adapter]} quickstarts</strong>
      <div>
        {[
          { name: 'Angular', Mark: AngularMark },
          { name: 'React', Mark: ReactMark },
        ].map(({ name, Mark }) => (
          <a
            key={name}
            aria-label={`${name} quickstart`}
            href={`/docs/${name.toLowerCase()}/${adapter}/getting-started/quickstart`}
          >
            <Mark />
            {name}
            <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}
