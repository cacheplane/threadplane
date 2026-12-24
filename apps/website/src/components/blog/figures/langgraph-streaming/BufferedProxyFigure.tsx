'use client';
import { ChatRows, type ChatRow } from '../ChatRows';
import { Figure } from '../Figure';
import { StepperControls, useStepper } from '../Stepper';
import { streamingScenario as s } from './scenario';

const CLOSED = s.proxy.sent.length - 1;

function Browser({ label, received, done }: { label: string; received: number; done: boolean }) {
  const rows: ChatRow[] = [{ role: 'user', text: s.question }];
  if (received) rows.push({ role: 'assistant', text: s.chunks.slice(0, received).join('') });
  return (
    <section className="blog-stream-pane" aria-label={label}>
      <p className="blog-stream-heading">{label}</p>
      <div className="blog-chat blog-stream-chat">
        <ChatRows rows={rows} />
        {done ? null : <p className="blog-chat-status">{s.receiving}</p>}
      </div>
    </section>
  );
}

/**
 * Figure 2 of the LangGraph streaming post: the same reply through a proxy
 * that passes chunks on and one that buffers them. Opens partway through, the
 * only time the two browsers differ.
 */
export function BufferedProxyFigure() {
  const stepper = useStepper(s.proxy.sent.length, 600, s.proxy.initial);
  const done = stepper.step === CLOSED;
  const sent = Math.min(stepper.step, s.chunks.length);

  return (
    <Figure
      number={2}
      width="wide"
      caption="Both servers stream the same six chunks. A buffering proxy holds them until the stream closes, so its reader waits the whole time and then gets everything at once."
    >
      <div className="blog-stream">
        <div className="blog-stream-panes">
          <Browser label={s.proxy.passing.label} received={sent} done={done} />
          <Browser label={s.proxy.buffering.label} received={done ? s.chunks.length : 0} done={done} />
        </div>
        <StepperControls stepper={stepper} nextLabel="Next chunk" announce={s.proxy.sent[stepper.step]} />
      </div>
    </Figure>
  );
}
