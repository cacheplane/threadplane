'use client';

import { useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import styles from './strands.module.css';

type Receipt = 'Booked' | 'Declined';

export function ApprovalDemo() {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [dropReply, setDropReply] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const checking = receipt !== null && dropReply;

  function decide(result: Receipt) {
    setReceipt(result);
    status.current?.focus();
  }

  return (
    <figure className={`workflow-frame ${styles.demo}`} id="demo">
      <div className="workflow-demo">
        <div className="workflow-label">Meeting approval · Simulation</div>
        <h2>Reserve Tuesday at 10:00?</h2>
        <div ref={status} tabIndex={-1} role="status" aria-atomic="true">
          <div className="workflow-row">
            <code>reserve</code>
            <strong>
              {checking ? 'Outcome unknown' : receipt ?? 'Paused'}
            </strong>
          </div>
          <p>
            {checking
              ? 'The reply was lost. Read the receipt without sending another decision.'
              : receipt === 'Booked'
              ? 'The receipt confirms the meeting was booked.'
              : receipt === 'Declined'
              ? 'The receipt confirms you declined the meeting.'
              : 'Strands is waiting for your decision before it books the slot.'}
          </p>
        </div>
        <div className={styles.controls}>
          {receipt ? (
            <div className={styles.selection}>
              Your decision
              <b>{receipt === 'Booked' ? 'Approve' : 'Decline'}</b>
            </div>
          ) : (
            <label className={styles.simulate}>
              <input
                type="checkbox"
                checked={dropReply}
                onChange={(event) => setDropReply(event.target.checked)}
              />
              Simulate a lost response
            </label>
          )}
          <div className="workflow-actions">
            <Button
              onClick={() => {
                if (checking) setDropReply(false);
                else if (receipt) setReceipt(null);
                else decide('Booked');
              }}
            >
              {checking ? 'Check receipt' : receipt ? 'Try again' : 'Approve'}
            </Button>
            {!receipt && (
              <Button variant="secondary" onClick={() => decide('Declined')}>
                Decline
              </Button>
            )}
          </div>
        </div>
        <noscript>
          <p>Run the local starter below to approve or decline.</p>
        </noscript>
      </div>
      <figcaption className="workflow-note">
        Browser only · No calendar connected
      </figcaption>
    </figure>
  );
}
