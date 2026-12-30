import { useState } from 'react';

export function Forecast({ high }: { high: number }) {
  const [celsius, setCelsius] = useState(false);
  const value = celsius ? Math.round(((high - 32) * 5) / 9) : high;

  return (
    <div className="trip-forecast">
      Saturday’s high
      <strong>
        {value}°{celsius ? 'C' : 'F'}
      </strong>
      <button
        type="button"
        aria-label={celsius ? 'Show Fahrenheit' : 'Show Celsius'}
        onClick={() => setCelsius(!celsius)}
      >
        Show °{celsius ? 'F' : 'C'}
      </button>
    </div>
  );
}
