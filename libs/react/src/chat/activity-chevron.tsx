/** A decorative disclosure marker shared by reasoning, traces and tool rows. */
export function ActivityChevron({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`tp-activity-chevron ${className}`.trim()}
      width="10"
      height="10"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 3l5 5-5 5" />
    </svg>
  );
}
