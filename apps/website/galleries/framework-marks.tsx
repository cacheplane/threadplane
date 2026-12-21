import { useId } from 'react';

export function AngularMark() {
  const gradient = useId();
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2="1" y2="1">
          <stop stopColor="#ff2d52" />
          <stop offset=".55" stopColor="#e0047b" />
          <stop offset="1" stopColor="#9224fe" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradient})`}
        d="M16.712 17.711H7.288l-1.204 2.916L12 24l5.916-3.373-1.204-2.916ZM14.692 0l7.832 16.855.814-12.856L14.692 0ZM9.308 0 .662 3.999l.814 12.856L9.308 0Zm-.405 13.93h6.198L12 6.396 8.903 13.93Z"
      />
    </svg>
  );
}
export function ReactMark() {
  return (
    <svg width="26" height="26" viewBox="-12 -12 24 24" aria-hidden="true">
      <g stroke="#06a6d4" fill="none" strokeWidth="1.05">
        <ellipse rx="11" ry="4.3" />
        <ellipse rx="11" ry="4.3" transform="rotate(60)" />
        <ellipse rx="11" ry="4.3" transform="rotate(120)" />
      </g>
      <circle fill="#06a6d4" r="2.1" />
    </svg>
  );
}
