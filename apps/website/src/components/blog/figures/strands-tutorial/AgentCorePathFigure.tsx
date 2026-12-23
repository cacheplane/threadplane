import { BeforeAfter } from '../BeforeAfter';
import { Figure } from '../Figure';
import { strandsScenario } from './scenario';

type Path = (typeof strandsScenario.agentCore)['local' | 'hosted'];

function PathSteps({ path }: { path: Path }) {
  return (
    <div className="blog-path">
      <p className="blog-path-url">
        <code>{path.browserUrl}</code>
      </p>
      <ol className="blog-path-hops">
        {path.hops.map((hop) => (
          <li key={hop}>{hop}</li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Figure 2 of the Strands tutorial: the same server on your machine and on
 * AgentCore. A server component; it ships no JavaScript.
 */
export function AgentCorePathFigure() {
  const { local, hosted } = strandsScenario.agentCore;
  return (
    <Figure
      number={2}
      width="wide"
      caption="The container keeps its port and both routes. Only the session URL changes, and a route you own adds identity on the way in."
    >
      <BeforeAfter
        beforeLabel={local.label}
        afterLabel={hosted.label}
        before={<PathSteps path={local} />}
        after={<PathSteps path={hosted} />}
      />
    </Figure>
  );
}
