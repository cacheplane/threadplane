import Link from 'next/link';
import {
  type LucideIcon,
  Blocks,
  Braces,
  Cpu,
  Database,
  MessageSquareText,
  PanelsTopLeft,
  Send,
} from 'lucide-react';
import { Container } from '../../ui/Container';
import { Section } from '../../ui/Section';
import { Landscape } from './Landscape';
import { HomeExamples } from './HomeExamples';
import { libraryMarks } from './marks';

const libraries = [
  {
    id: 'a2ui',
    name: 'Google A2UI',
    more: 'Explore A2UI',
    intro:
      'Stream a form as JSON. Update a single field while someone types in another.',
  },
  {
    id: 'answer-ui',
    name: 'Intelligent Answer UI',
    more: 'Explore Answer UI',
    intro:
      'Your agent streams JSX inside Markdown. Use the first control before the reply is complete.',
  },
  {
    id: 'render',
    name: 'Vercel json-render',
    more: 'Explore json-render',
    intro:
      'Your agent sends a JSON spec. Your app maps it to Angular or React components you already ship.',
  },
] as const;

export function GenerativeUI() {
  return (
    <Section className="home-generative" ariaLabelledBy="landscape-title">
      <Container>
        <Landscape />
        {libraries.map(({ id, name, more, intro }) => (
          <section
            key={id}
            id={id}
            className="chapter"
            aria-labelledby={id + '-title'}
          >
            <div className="about">
              <h2 id={id + '-title'}>
                <img src={libraryMarks[id]} width={48} height={48} alt="" />
                {name}
              </h2>
              <p>{intro}</p>
              <Link className="home-text-link" href={'/' + id} prefetch={false}>
                {more} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <HomeExamples id={id} name={name} />
            {id === 'answer-ui' ? <Pipeline /> : <Breakdown id={id} />}
          </section>
        ))}
      </Container>
    </Section>
  );
}

const details = {
  a2ui: [
    [
      'Create the surface',
      <>
        The agent names a catalog and sends a component tree.{' '}
        <code>runtime.apply()</code> creates the surface and its data model.
      </>,
    ],
    [
      'Keep edits local',
      <>
        The slider reads and writes <code>/budget</code>. A patch to{' '}
        <code>/guests/1/name</code> changes only the second guest.
      </>,
    ],
    [
      'Handle the action',
      <>
        Selecting a flight calls <code>send()</code> with the flight ID. Your
        server validates it before booking.
      </>,
    ],
  ],
  render: [
    [
      'Register your components',
      <>
        Map <code>Card</code>, <code>Stepper</code> and <code>StatCard</code> to
        views in your design system.
      </>,
    ],
    [
      'Bind the state',
      <>
        The spec starts at three nights. <code>$bindState</code> lets the
        stepper write to <code>/nights</code>.
      </>,
    ],
    [
      'Calculate the price',
      <>
        The renderer reads the new value with <code>$state</code> and calls your{' '}
        <code>totalPrice</code> function. The total changes in place.
      </>,
    ],
  ],
} as const;
function DiagramNode({
  icon: Icon,
  name,
  hint,
}: {
  icon: LucideIcon;
  name: string;
  hint: string;
}) {
  return (
    <div className="node">
      <Icon aria-hidden="true" />
      <div>
        <strong>{name}</strong>
        {hint && <small>{hint}</small>}
      </div>
    </div>
  );
}
function Arrow({ label, dual = false }: { label: string; dual?: boolean }) {
  return (
    <div className={'wire' + (dual ? ' dual' : '')}>
      <span>{label}</span>
    </div>
  );
}
function Architecture({ id }: { id: keyof typeof details }) {
  const isAgent = id === 'a2ui';
  return (
    <div className="mini-diagram">
      <DiagramNode
        icon={isAgent ? Send : Braces}
        name={isAgent ? 'Your agent' : 'JSON spec'}
        hint={isAgent ? 'A2UI 1.0' : 'root · elements · state'}
      />
      <Arrow label={isAgent ? 'createSurface' : 'spec'} />
      <DiagramNode
        icon={isAgent ? Database : PanelsTopLeft}
        name={isAgent ? 'A2UI runtime' : 'RenderSpec'}
        hint={
          isAgent ? 'Components + data model' : 'Registry + functions + store'
        }
      />
      <Arrow dual={isAgent} label={isAgent ? '@path' : 'props'} />
      <DiagramNode
        icon={Blocks}
        name="Angular or React"
        hint={isAgent ? 'Native controls' : 'Your components'}
      />
      <div className="loop" aria-hidden="true">
        <i>{isAgent ? 'action → send()' : 'write → store'}</i>
      </div>
    </div>
  );
}
function Breakdown({ id }: { id: keyof typeof details }) {
  return (
    <div className="mechanics">
      <section>
        <h3 className="sub">How it works</h3>
        <ol className="notes">
          {details[id].map(([name, copy], i) => (
            <li key={name}>
              <span className="dot">{i + 1}</span>
              <div>
                <h4>{name}</h4>
                <p>{copy}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h3 className="sub">Architecture</h3>
        <Architecture id={id} />
      </section>
    </div>
  );
}
const stages = [
  [MessageSquareText, 'Agent', 'Markdown reply'],
  [Braces, 'Compiler', 'Restricted JSX'],
  [Cpu, 'QuickJS worker', 'Isolated state'],
  [PanelsTopLeft, 'Angular or React', 'Validated frame'],
] as const;
function Pipeline() {
  return (
    <section className="pipeline">
      <h3 className="sub">Architecture</h3>
      <div className="route">
        {stages.map(([Icon, name, hint], i) => (
          <div className="stop" key={name}>
            <DiagramNode icon={Icon} name={name} hint={hint} />
            {i < 3 && (
              <div className="across">
                <span>{['Block', 'Program', 'Frame'][i]}</span>
              </div>
            )}
          </div>
        ))}
        <div className="feedback">
          <span>Input</span>
        </div>
      </div>
    </section>
  );
}
