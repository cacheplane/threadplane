'use client';
import { useId } from 'react';
import { Figure } from '../Figure';
import { useRadioGroup } from '../use-radio-group';
import { inDatabase, rewardFor, rlScenario as s, type Clock, type OutcomeEvent } from './scenario';

const DAYS = Array.from({ length: s.retryDay + 1 }, (_, index) => index);

const REWARD = { '1': '+1', '-1': '−1', null: 'Not scored yet' } as const;

function status(event: OutcomeEvent, buildDay: number, cutoffDay: number, clock: Clock): string {
  if (event.receivedDay > buildDay) return 'Not in the database yet';
  if (event.kind !== 'wrong_destination') return 'In the database';
  const known = (clock === 'filed' ? event.occurredDay : event.receivedDay) < cutoffDay;
  const when = clock === 'received' ? event.receivedDay : event.occurredDay;
  const inWindow = when < s.windowDays;
  if (!inWindow) return 'Counted outside the seven days';
  if (!known) return 'Arrived after the cutoff';
  return 'Counts against the booking';
}

/**
 * Figure 1 of the storage post: three exports of trip 83 under three ways of
 * reading the outcome table's two timestamps. Only the rule that uses both
 * gives +1, −1, +1.
 */
export function RewardClockFigure() {
  const exportLabel = useId();
  const clockLabel = useId();
  const exports = useRadioGroup(s.exports.length);
  const clocks = useRadioGroup(s.clocks.length);
  const current = s.exports[exports.selected];
  const clock = s.clocks[clocks.selected].id;
  const reward = rewardFor(current, clock);
  const complaint = s.events[2];
  const present = inDatabase(s.events, current.buildDay);

  return (
    <Figure
      number={1}
      width="wide"
      caption="The complaint is filed on day 1 and reaches us on day 9. Judge it by both dates and last week’s export rebuilds exactly as it was."
    >
      <div className="blog-reward">
        <div className="blog-reward-controls">
          <div className="blog-reward-control">
            <p id={exportLabel} className="blog-reward-control-label">
              Export
            </p>
            <div className="blog-reward-options" role="radiogroup" aria-labelledby={exportLabel}>
              {s.exports.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...exports.radioProps(index)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="blog-reward-control">
            <p id={clockLabel} className="blog-reward-control-label">
              Dates the scoring reads
            </p>
            <div className="blog-reward-options" role="radiogroup" aria-labelledby={clockLabel}>
              {s.clocks.map((item, index) => (
                <button key={item.id} type="button" data-mdx-chrome {...clocks.radioProps(index)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="blog-reward-days" aria-hidden="true">
          {DAYS.map((d) => (
            <span
              key={d}
              className="blog-reward-day"
              data-window={d < s.windowDays ? '' : undefined}
              data-cutoff={d === current.cutoffDay ? '' : undefined}
              data-build={d === current.buildDay ? '' : undefined}
            >
              <span className="blog-reward-day-number">{d}</span>
              <span className="blog-reward-day-marks">
                {d === complaint.occurredDay ? <span className="blog-reward-mark" data-mark="filed" /> : null}
                {d === complaint.receivedDay ? <span className="blog-reward-mark" data-mark="received" /> : null}
              </span>
            </span>
          ))}
        </div>
        <ul className="blog-reward-legend" aria-hidden="true">
          <li>
            <span className="blog-reward-swatch" data-swatch="window" />
            Seven days after confirmation
          </li>
          <li>
            <span className="blog-reward-mark" data-mark="filed" />
            Complaint filed
          </li>
          <li>
            <span className="blog-reward-mark" data-mark="received" />
            Complaint received
          </li>
          <li>
            <span className="blog-reward-swatch" data-swatch="cutoff" />
            Feedback cutoff
          </li>
        </ul>

        <table className="blog-reward-events" aria-label="Trip 83’s outcome events, as this export sees them">
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">Occurred</th>
              <th scope="col">Received</th>
              <th scope="col">In this export</th>
            </tr>
          </thead>
          <tbody>
            {s.events.map((event) => (
              <tr key={event.id} data-present={present.includes(event) ? '' : undefined}>
                <th scope="row">{event.label}</th>
                <td>{event.occurred}</td>
                <td>{event.received}</td>
                <td>{status(event, current.buildDay, current.cutoffDay, clock)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="blog-reward-result">
          <p className="blog-reward-note">{current.note}</p>
          <p role="status" className="blog-reward-score">
            <span>Reward for trip 83</span>
            <b data-reward={String(reward)}>{REWARD[String(reward) as keyof typeof REWARD]}</b>
          </p>
        </div>
      </div>
    </Figure>
  );
}
