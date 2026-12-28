import { Container } from '../ui/Container';
import { Section } from '../ui/Section';
import { WhitePaperForm, type WhitepaperId } from '../landing/WhitePaperForm';
import type { PublicFormPolicy } from '../../lib/growth/form-policy';
import { WHITEPAPERS } from '../../lib/whitepapers';

export function LibraryReport({
  paper,
  formPolicy,
}: {
  paper: WhitepaperId;
  formPolicy: PublicFormPolicy;
}) {
  return (
    <Section id="whitepaper-block" ariaLabelledBy="wp-heading">
      <Container>
        <div className="library-report">
          <div>
            <h2 id="wp-heading">{WHITEPAPERS[paper].title}</h2>
            <p>{WHITEPAPERS[paper].subtitle}</p>
          </div>
          <div className="library-report-form">
            <WhitePaperForm
              paper={paper}
              formPolicy={formPolicy}
              surface="home_whitepaper"
              sourceSection="whitepaper-block"
              idPrefix={`wp-${paper}`}
            />
          </div>
        </div>
      </Container>
    </Section>
  );
}
