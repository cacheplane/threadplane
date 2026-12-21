import { BeforeAfter } from '../BeforeAfter';
import { Figure } from '../Figure';
import { release030Scenario } from './scenario';

const { turn, context } = release030Scenario;

function Turn({ slotted }: { slotted: boolean }) {
  const kept = turn.filter((region) => !region.replaced);
  const replaced = turn.filter((region) => region.replaced);
  return (
    <ol className="blog-slot-turn">
      {slotted ? (
        <li className="blog-slot-region" data-slot="true">
          <span className="blog-slot-label">Your chatActivityTemplate</span>
          <span className="blog-slot-context">
            {context.map((name) => (
              <code key={name}>{name}</code>
            ))}
          </span>
        </li>
      ) : (
        replaced.map((region) => (
          <li
            key={region.element}
            className="blog-slot-region"
            data-replaced="true"
          >
            <span className="blog-slot-label">{region.label}</span>
            <code>{region.element}</code>
          </li>
        ))
      )}
      {kept.map((region) => (
        <li key={region.element} className="blog-slot-region">
          <span className="blog-slot-label">{region.label}</span>
          <code>{region.element}</code>
        </li>
      ))}
    </ol>
  );
}

/**
 * Figure 2 of the 0.3.0 release post: an assistant turn in `<chat>` at
 * v0.3.0, top to bottom, without and with a `chatActivityTemplate`. A server
 * component: it shows a structure, so it ships no JavaScript.
 */
export function ActivitySlotFigure() {
  return (
    <Figure
      number={2}
      width="wide"
      caption="The template takes over the reasoning pill and the tool calls. Everything after them still renders the way it did."
    >
      <BeforeAfter
        beforeLabel="Without the template"
        afterLabel="With chatActivityTemplate"
        before={<Turn slotted={false} />}
        after={<Turn slotted />}
      />
    </Figure>
  );
}
