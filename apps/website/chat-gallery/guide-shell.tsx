import { lazy } from 'react';
import { tripSession } from './layout-data';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));

export default function ChatShell({
  framework,
  variant,
}: {
  framework: 'angular' | 'react';
  variant: string;
}) {
  const view = variant === 'welcome' ? 'welcome' : 'header';
  const session = tripSession(view === 'welcome' ? null : 'portland');
  return framework === 'angular' ? (
    <AngularChat key={view} config={{ session }} view={view} />
  ) : (
    <ReactChat key={view} config={session} view={view} />
  );
}
