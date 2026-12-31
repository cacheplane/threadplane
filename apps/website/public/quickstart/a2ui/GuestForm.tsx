'use client';

import { useEffect, useState } from 'react';
import { A2uiSurface } from '@threadplane/react/a2ui';
import { createBooking } from './booking';

export function GuestForm({ initial = '' }: { initial?: string }) {
  const [runtime, setRuntime] = useState<ReturnType<typeof createBooking>>();
  const [lastAction, report] = useState('No action yet');

  useEffect(() => {
    const booking = createBooking(initial, report);
    report('No action yet');
    setRuntime(booking);
    return () => booking.dispose();
  }, [initial]);

  return (
    <>
      {runtime && <A2uiSurface runtime={runtime} surfaceId="booking" />}
      <output style={{ whiteSpace: 'pre-wrap' }}>{lastAction}</output>
    </>
  );
}
