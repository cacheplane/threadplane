'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { rlScenario as s } from './scenario';

type Cell = 'clean' | 'complaint' | 'none';

function cells(router: (typeof s.routers)[number]): Cell[] {
  const clean = router.confirmed - router.complaints;
  return Array.from({ length: router.requests }, (_, index) =>
    index < clean ? 'clean' : index < router.confirmed ? 'complaint' : 'none',
  );
}

/**
 * Figure 2 of the storage post: the "always ask" router looks perfect when
 * only confirmed bookings count, and worse once every request does.
 */
export function DenominatorFigure() {
  const label = useId();
  const { selected, radioProps } = useRadioGroup(s.denominators.length);
  const perRequest = s.denominators[selected].id === 'request';

  return (
    <Figure
      number={2}
      caption="Count only confirmed bookings and asking everybody looks perfect. Count every request and it books 21 fewer trips without a complaint."
    >
      <div className="blog-denominator" data-denominator={s.denominators[selected].id}>
        <p id={label} className="blog-visually-hidden">
          Count results
        </p>
        <div className="blog-reward-options" role="radiogroup" aria-labelledby={label}>
          {s.denominators.map((item, index) => (
            <button key={item.id} type="button" data-mdx-chrome {...radioProps(index)}>
              {item.label}
            </button>
          ))}
        </div>
        {s.routers.map((router) => (
          <section key={router.id} className="blog-denominator-row" aria-label={router.label}>
            <p className="blog-denominator-label">{router.label}</p>
            <span className="blog-denominator-grid" aria-hidden="true">
              {cells(router).map((cell, index) => (
                <span key={index} className="blog-denominator-cell" data-cell={cell} />
              ))}
            </span>
            <p className="blog-denominator-summary" aria-live="polite">{perRequest ? router.perRequest : router.perBooking}</p>
          </section>
        ))}
        <ul className="blog-denominator-legend" aria-hidden="true">
          <li>
            <span className="blog-denominator-cell" data-cell="clean" />
            Booked, no complaint
          </li>
          <li>
            <span className="blog-denominator-cell" data-cell="complaint" />
            Booked, then a complaint
          </li>
          <li>
            <span className="blog-denominator-cell" data-cell="none" />
            No booking
          </li>
        </ul>
        <p className="blog-denominator-note">Hypothetical numbers: 100 requests per router</p>
      </div>
    </Figure>
  );
}
