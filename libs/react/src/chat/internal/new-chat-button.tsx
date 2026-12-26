export function NewChatButton({
  label,
  onNewChat,
}: {
  label: string;
  onNewChat: () => void;
}) {
  return (
    <button
      type="button"
      className="tp-chat-sidenav-sections__new"
      aria-label={label}
      title={label}
      onClick={() => onNewChat()}
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
