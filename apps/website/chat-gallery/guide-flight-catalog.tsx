import { lazy } from 'react';
import { A2uiMessageSurfaces, a2uiBasicCatalog } from '@threadplane/react/a2ui';
import { experimentalFoundation } from '@threadplane/react/a2ui/foundation';
import { ChatMessage } from '@threadplane/react/chat';
import type { ReactRenderRegistry } from '@threadplane/react/render';
import { fareAlert, question } from './guide-flight-catalog-data';

const AngularCatalog = lazy(() => import('./guide-flight-catalog-angular'));
const catalog: ReactRenderRegistry = {
  ...a2uiBasicCatalog(),
  Text: ({ props }) => (
    <strong className="fare-summary">{String(props['text'] ?? '')}</strong>
  ),
};
const foundation = experimentalFoundation();

function ReactCatalog({ variant }: { variant: string }) {
  const content = { source: fareAlert(variant), streaming: false };
  return (
    <div className="native react tp-chat">
      <div className="trip-activity">
        <ChatMessage role="user">{question}</ChatMessage>
        <ChatMessage role="assistant" prevRole="user">
          <A2uiMessageSurfaces
            content={content}
            catalog={variant === 'custom' ? catalog : undefined}
            {...(variant === 'foundation' && foundation)}
          />
        </ChatMessage>
      </div>
    </div>
  );
}

export default function FlightCatalog({
  variant,
  framework,
}: {
  framework: 'angular' | 'react';
  guide: string;
  variant: string;
}) {
  const Preview = framework === 'angular' ? AngularCatalog : ReactCatalog;
  return <Preview key={variant} variant={variant} />;
}
