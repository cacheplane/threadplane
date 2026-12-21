'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { RefundCard } from './RefundCard';
import { refundScenario as s } from './scenario';

type Which = 'old' | 'current';
const CARDS: { which: Which; tone: 'stop' | 'ok' }[] = [
  { which: 'old', tone: 'stop' },
  { which: 'current', tone: 'ok' },
];

/**
 * Figure 1 of the React approvals post: two cards that show the same refund,
 * for two different pauses. Only the card for the current pause can answer;
 * the example's application ignores the other, and resume() never runs.
 */
export function StaleCardFigure() {
  const [pressed, setPressed] = useState<Partial<Record<Which, true>>>({});
  const [last, setLast] = useState<Which | null>(null);
  const results = useRef<Partial<Record<Which, HTMLParagraphElement | null>>>({});

  // The button that had focus is gone; the result that replaced it takes focus,
  // which announces it, so it sits outside any live region.
  useEffect(() => {
    if (last) results.current[last]?.focus();
  }, [last, pressed]);

  return (
    <Figure
      number={1}
      width="wide"
      caption="Both cards show the same refund. Only the one for the current pause can answer it, because the answer is matched to the thread, run and pause, not to what the card says."
    >
      <div className="blog-stale">
        <div className="blog-stale-row">
          {CARDS.map(({ which, tone }) => {
            const { label, identity } = s.stale[which];
            return (
              <section key={which} className="blog-stale-client" aria-label={label} data-which={which}>
                <p className="blog-stale-bar">{label}</p>
                <div className="blog-stale-screen">
                  <RefundCard footer={identity}>
                    {pressed[which] ? null : (
                      <button
                        type="button"
                        data-mdx-chrome
                        className="blog-refund-primary"
                        onClick={() => {
                          setPressed((current) => ({ ...current, [which]: true }));
                          setLast(which);
                        }}
                      >
                        {s.paths[0].label}
                      </button>
                    )}
                  </RefundCard>
                  {pressed[which] ? (
                    <p
                      ref={(node) => {
                        results.current[which] = node;
                      }}
                      tabIndex={-1}
                      className="blog-stale-result"
                      data-tone={tone}
                    >
                      {which === 'old' ? s.stale.refused : s.stale.sent}
                    </p>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
        <div className="blog-stale-footer">
          <button
            type="button"
            data-mdx-chrome
            className="blog-stale-reset"
            onClick={() => {
              setPressed({});
              setLast(null);
            }}
          >
            Reset
          </button>
        </div>
      </div>
    </Figure>
  );
}
