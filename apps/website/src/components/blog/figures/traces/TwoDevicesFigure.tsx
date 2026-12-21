'use client';
import { useEffect, useRef, useState } from 'react';
import { Figure } from '../Figure';
import { airportName, clockTime } from './labels';
import { tracesScenario as s } from './scenario';

const { trip, beforeChange, afterChange } = s.twoDevices;
const oregon = s.flights.oregon;
const maine = s.flights.maine;

type Outcome = 'accepted' | 'refused' | null;

/**
 * Figure 6 of the traces post: an old Approve button on the laptop, a newer
 * trip on the phone, and the server's version check between them.
 */
export function TwoDevicesFigure() {
  const [version, setVersion] = useState<number>(trip.before);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const note = useRef<HTMLParagraphElement>(null);

  // Approve removes the button that had focus; put focus on what replaced it.
  // The focus move is what announces it, so nothing here is a live region:
  // one would read the same result a second time.
  useEffect(() => {
    if (outcome) note.current?.focus();
  }, [outcome]);
  const changed = version === trip.after;
  const destination = changed ? maine.to : oregon.to;

  const approve = () => {
    if (outcome) return;
    setOutcome(changed ? 'refused' : 'accepted');
  };

  const reset = () => {
    setVersion(trip.before);
    setOutcome(null);
  };

  const serverLine =
    outcome === 'accepted'
      ? `offers v${trip.before} === trip v${version} → ${beforeChange.accepted} accepted`
      : `offers v${trip.before} !== trip v${version} → ${String(afterChange.accepted)}`;

  return (
    <Figure
      number={6}
      width="wide"
      caption="My laptop still holds version 2 offers. Once my phone moves the trip to version 3, the server refuses the old button."
    >
      <div className="blog-devices">
        <div className="blog-devices-row">
          <section className="blog-device" data-device="laptop" aria-label="Laptop">
            <p className="blog-device-bar">{`Laptop · loaded at trip v${trip.before}`}</p>
            <div className="blog-device-screen">
              <p className="blog-device-flight">
                <strong>{oregon.id}</strong>
                {` · ${clockTime(oregon.departs)} · ${airportName(oregon.to)}`}
              </p>
              {outcome === null ? (
                <button type="button" data-mdx-chrome className="blog-device-primary" onClick={approve}>
                  {`Approve flight to ${airportName(oregon.to)}`}
                </button>
              ) : null}
              <div className="blog-device-result">
                {outcome === 'accepted' ? (
                  <p ref={note} tabIndex={-1} className="blog-device-note" data-tone="ok">
                    {`Booked ${oregon.id} to ${airportName(oregon.to)}.`}
                  </p>
                ) : null}
                {outcome === 'refused' ? (
                  <p ref={note} tabIndex={-1} className="blog-device-note" data-tone="warn">
                    {`Your trip changed. The laptop shows the new itinerary and asks again: ${afterChange.reoffer} to ${airportName(maine.to)} at ${clockTime(maine.departs)}.`}
                  </p>
                ) : null}
              </div>
            </div>
          </section>
          <section className="blog-device" data-device="phone" aria-label="Phone">
            <p className="blog-device-bar">Phone</p>
            <div className="blog-device-screen">
              <p className="blog-device-trip">{`Trip v${version} · ${airportName(destination)}`}</p>
              <button
                type="button"
                data-mdx-chrome
                className="blog-device-secondary"
                disabled={changed || outcome !== null}
                onClick={() => setVersion(trip.after)}
              >
                Change destination to Maine
              </button>
            </div>
          </section>
        </div>
        <div className="blog-devices-footer">
          <ol className="blog-devices-server" aria-label="Server">
            {outcome ? (
              <li data-outcome={outcome}>
                <code>{serverLine}</code>
              </li>
            ) : null}
          </ol>
          <button type="button" data-mdx-chrome className="blog-devices-reset" onClick={reset}>
            Reset
          </button>
        </div>
      </div>
    </Figure>
  );
}
