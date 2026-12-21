'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { releaseScenario, type Receipt } from './scenario';

const { meeting, slot, length, receipts, clients } = releaseScenario.approval;

type Thread = (typeof clients)[number]['thread'];

/** Each thread's server lines, by outcome. */
const LINES = Object.fromEntries(clients.map(({ thread, lines }) => [thread, lines])) as Record<
  Thread,
  (typeof clients)[number]['lines']
>;

const TONE: Record<Receipt, 'ok' | 'warn' | 'neutral'> = {
  Booked: 'ok',
  'Slot unavailable': 'warn',
  Declined: 'neutral',
};

/**
 * Figure 3 of the 0.4.0 release post: the Strands example's design review,
 * proposed to two people in two clients. Whoever approves first books the
 * slot; the server's unique reservation turns the second approval into a
 * "Slot unavailable" receipt.
 */
export function ApprovalRaceFigure() {
  const [holder, setHolder] = useState<Thread | null>(null);
  const [answers, setAnswers] = useState<Partial<Record<Thread, Receipt>>>({});
  const [log, setLog] = useState<{ thread: Thread; line: string; outcome: Receipt }[]>([]);
  const [lastAnswered, setLastAnswered] = useState<Thread | null>(null);
  const receiptRefs = useRef<Partial<Record<Thread, HTMLParagraphElement | null>>>({});

  // Answering removes the buttons that had focus; put focus on the receipt.
  // The focus move is what announces it, so nothing here is a live region:
  // one would read the same result a second time.
  useEffect(() => {
    if (lastAnswered !== null) receiptRefs.current[lastAnswered]?.focus();
  }, [lastAnswered, answers]);

  const answer = (thread: Thread, approved: boolean) => {
    if (answers[thread]) return;
    let receipt: Receipt;
    let line: string;
    if (!approved) {
      receipt = receipts.declined;
      line = LINES[thread].declined;
    } else if (holder === null) {
      receipt = receipts.booked;
      line = LINES[thread].booked;
      setHolder(thread);
    } else {
      receipt = receipts.unavailable;
      line = LINES[thread].unavailable;
    }
    setAnswers((current) => ({ ...current, [thread]: receipt }));
    setLog((current) => [...current, { thread, line, outcome: receipt }]);
    setLastAnswered(thread);
  };

  const reset = () => {
    setHolder(null);
    setAnswers({});
    setLog([]);
    setLastAnswered(null);
  };

  return (
    <Figure
      number={3}
      width="wide"
      caption="Both people approved. The receipt, not the button, tells each screen what happened."
    >
      <div className="blog-race">
        <div className="blog-race-row">
          {clients.map(({ thread, label }) => {
            const receipt = answers[thread];
            return (
              <section key={thread} className="blog-race-client" aria-label={label}>
                <p className="blog-race-bar">{label}</p>
                <div className="blog-race-screen">
                  <div className="blog-race-proposal">
                    <p className="blog-race-meeting">{meeting}</p>
                    <p className="blog-race-slot">{`${slot} · ${length}`}</p>
                    {receipt ? null : (
                      <div className="blog-race-actions">
                        <button
                          type="button"
                          data-mdx-chrome
                          className="blog-race-approve"
                          onClick={() => answer(thread, true)}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          data-mdx-chrome
                          className="blog-race-decline"
                          onClick={() => answer(thread, false)}
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="blog-race-result">
                    {receipt ? (
                      <p
                        ref={(node) => {
                          receiptRefs.current[thread] = node;
                        }}
                        tabIndex={-1}
                        className="blog-race-receipt"
                        data-tone={TONE[receipt]}
                      >
                        {receipt}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
        <div className="blog-race-footer">
          <ol className="blog-race-server" aria-label="Server">
            {log.map((entry) => (
              <li key={entry.thread} data-tone={TONE[entry.outcome]}>
                <code>{entry.line}</code>
              </li>
            ))}
          </ol>
          <button type="button" data-mdx-chrome className="blog-race-reset" onClick={reset}>
            Reset
          </button>
        </div>
      </div>
    </Figure>
  );
}
