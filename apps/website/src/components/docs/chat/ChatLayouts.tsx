import Link from 'next/link';
import '../../../styles/chat-layouts.css';

const layouts = [
  {
    slug: 'chat',
    react: 'Chat',
    example: 'Plan a trip in a full-page conversation.',
  },
  {
    slug: 'chat-sidebar',
    react: 'ChatSidebar',
    example: 'Keep the itinerary in view as you chat.',
  },
  {
    slug: 'chat-popup',
    react: 'ChatPopup',
    example: 'Ask for help without leaving checkout.',
  },
] as const;

type Layout = (typeof layouts)[number]['slug'] | 'chat-sidenav';

export function LayoutPreview({ layout }: { layout: Layout }) {
  const embedded = layout === 'chat';
  const popup = layout === 'chat-popup';
  const gold = '#ffbf31';

  return (
    <svg
      className="chat-layout-icon"
      viewBox="0 0 192 124"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="188" height="120" rx="8" fill="#fff" />
      <circle cx="12" cy="10" r="2" />
      <circle cx="19" cy="10" r="2" />
      <circle cx="26" cy="10" r="2" />
      {embedded ? (
        <path d="M2 18H190V114Q190 122 182 122H10Q2 122 2 114Z" fill={gold} />
      ) : layout === 'chat-sidenav' ? (
        <>
          <path d="M2 18H62V122H10Q2 122 2 114Z" fill={gold} />
          <path
            d="M14 35h36M14 49h28M14 63h32"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <rect x="14" y="32" width="46" height="6" rx="3" />
          <g fill="#dee5ee">
            <rect x="14" y="48" width={popup ? 164 : 80} height="24" rx="4" />
            <rect x="14" y="82" width="72" height="4" rx="2" />
            <rect x="14" y="92" width="56" height="4" rx="2" />
          </g>
          {popup ? (
            <g fill={gold} stroke="currentColor" strokeWidth="2">
              <rect x="98" y="28" width="82" height="64" rx="8" />
              <circle cx="172" cy="106" r="8" />
            </g>
          ) : (
            <path
              d="M106 18H190V114Q190 122 182 122H106Z"
              fill={gold}
              stroke="currentColor"
              strokeWidth="2"
            />
          )}
        </>
      )}
      <g
        transform={
          embedded
            ? 'translate(48 32) scale(1.5)'
            : layout === 'chat-sidenav'
            ? 'translate(78 32) scale(1.5)'
            : popup
            ? 'translate(107 36)'
            : 'translate(116 30)'
        }
      >
        <rect x="26" width="38" height="10" rx="5" />
        <rect y="17" width="48" height="3" rx="1.5" />
        <rect y="24" width="32" height="3" rx="1.5" />
        <g transform={`translate(0 ${layout === 'chat-sidebar' ? 66 : 36})`}>
          <rect
            width="64"
            height="12"
            rx="6"
            fill={layout === 'chat-sidenav' ? '#dee5ee' : '#fff'}
          />
          <circle cx="58" cy="6" r="4" />
        </g>
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="2" width="188" height="120" rx="8" />
        <path d="M2 18H190" />
      </g>
    </svg>
  );
}

export function ChatLayouts({ framework }: { framework: 'angular' | 'react' }) {
  return (
    <div className="chat-layouts">
      {layouts.map(({ slug, react, example }) => (
        <Link
          key={slug}
          href={`/docs/${framework}/chat/components/${slug}`}
          data-mdx-chrome
        >
          <LayoutPreview layout={slug} />
          <span>
            <strong>{`<${framework === 'angular' ? slug : react}>`}</strong>
            {example}
          </span>
        </Link>
      ))}
    </div>
  );
}
