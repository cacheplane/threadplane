import { BeforeAfter } from '../BeforeAfter';
import { Figure } from '../Figure';
import { runtimeSwapScenario } from './scenario';

const { prior, booking } = runtimeSwapScenario.snapshot;

const json = (value: unknown) => JSON.stringify(value, null, 2);

/**
 * Figure 2 of the runtime-swap post: the Strands example's schedule state
 * (illustrative values, the example's own keys) after a booking hook, when the hook returns only the booking and when it
 * returns the whole schedule. A Strands snapshot replaces the state, so only
 * the second keeps the availability. Server component, no JavaScript.
 */
export function SnapshotStateFigure() {
  return (
    <Figure
      number={2}
      width="wide"
      caption="A Strands snapshot replaces the whole state. Return only the booking and the availability beside it is gone."
    >
      <div className="blog-rt-snapshot">
        <div className="blog-rt-prior">
          <p className="blog-rt-label">State before the booking</p>
          <pre>
            <code>{json(prior)}</code>
          </pre>
          <p className="blog-rt-source">Illustrative values, in the shape the example’s booking hook returns.</p>
        </div>
        <BeforeAfter
          beforeLabel="The hook returns only the booking"
          afterLabel="The hook returns the whole schedule"
          before={
            <>
              <pre>
                <code>{json({ booking })}</code>
              </pre>
              <p className="blog-rt-note" data-tone="warn">
                The availability is gone.
              </p>
            </>
          }
          after={
            <>
              <pre>
                <code>{json({ ...prior, booking })}</code>
              </pre>
              <p className="blog-rt-note" data-tone="ok">
                Both keys survive.
              </p>
            </>
          }
        />
      </div>
    </Figure>
  );
}
