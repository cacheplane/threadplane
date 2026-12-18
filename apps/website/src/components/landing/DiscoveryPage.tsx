import type { ComponentProps } from 'react';
import Link from 'next/link';
import { Container } from '../ui/Container';
import { Button } from '../ui/Button';
import { WorkflowPreview } from './WorkflowPreview';
import '../../styles/discovery.css';

type Destination = readonly [label: string, href: string];

interface DiscoveryProps {
  kind: ComponentProps<typeof WorkflowPreview>['kind'];
  title: string;
  intro: string;
  actions: readonly [Destination, Destination];
  steps: ReadonlyArray<
    readonly [title: string, explanation: string, link: Destination]
  >;
  further: readonly Destination[];
}

export function DiscoveryPage({
  kind,
  title,
  intro,
  actions,
  steps,
  further,
}: DiscoveryProps) {
  return (
    <Container className="discovery">
      <div className="discovery-lead">
        <div>
          <h1>{title}</h1>
          <p>{intro}</p>
          <div className="workflow-actions">
            {actions.map(([label, href], i) => (
              <Button
                key={href}
                variant={i && (kind === 'react' || kind === 'angular') ? 'secondary' : 'primary'}
                href={href}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        <WorkflowPreview kind={kind} />
      </div>
      <ol className="discovery-steps">
        {steps.map(([heading, body, [label, href]], index) => (
          <li key={heading}>
            <span aria-hidden="true">0{index + 1}</span>
            <h2>{heading}</h2>
            <p>{body}</p>
            <Link href={href}>
              {label} <span aria-hidden="true">↗</span>
            </Link>
          </li>
        ))}
      </ol>
      <nav className="discovery-reading" aria-label="Further reading">
        <h2>Further reading</h2>
        <div>
          {further.map(([label, href]) => (
            <Link href={href} key={href}>
              {label} <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </nav>
    </Container>
  );
}
