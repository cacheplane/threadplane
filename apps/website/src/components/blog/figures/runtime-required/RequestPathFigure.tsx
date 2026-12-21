import { Figure } from '../Figure';
import { runtimeRequiredScenario } from './scenario';

const { designs } = runtimeRequiredScenario;

/**
 * Figure 1 of the "why do agent UI libraries require a runtime" post: three
 * request paths, who owns the code in each box, and where the agent loop
 * runs. Server component, no JavaScript.
 */
export function RequestPathFigure() {
  return (
    <Figure
      number={1}
      width="wide"
      caption="Every design has a server between the browser and the model. The question is whose code runs in it, and where the loop lives."
    >
      <div className="blog-rt-paths">
        {designs.map((design) => (
          <section key={design.title} className="blog-rt-path" aria-label={design.title}>
            <p className="blog-rt-path-title">{design.title}</p>
            <ol className="blog-rt-path-boxes">
              {design.boxes.map((box) => (
                <li key={box.name} className="blog-rt-box" data-owner={box.owner} data-loop={box.runsLoop ? 'true' : undefined}>
                  <span className="blog-rt-box-name">{box.name}</span>
                  <span className="blog-rt-box-owner">{box.ownerLabel}</span>
                  {box.runsLoop ? <span className="blog-rt-tag">Agent loop</span> : null}
                </li>
              ))}
            </ol>
            <p className="blog-rt-path-loop">{design.loop}</p>
          </section>
        ))}
      </div>
    </Figure>
  );
}
