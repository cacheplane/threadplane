'use client';

import {
  Children,
  isValidElement,
  useContext,
  useId,
  useState,
  type ReactNode,
} from 'react';
import {
  AppWindow,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Square,
} from 'lucide-react';
import { WebsiteWorkspaceLayoutContext } from '../../workspace/WebsiteWorkspaceRoot';
import '../../../styles/quickstart.css';
import '../../../styles/chat-overview.css';
import '../../../styles/chat-layout-demo.css';

const modes = [
  ['embedded', 'Embedded', Square],
  ['popup', 'Popup', AppWindow],
  ['sidebar', 'Sidebar', PanelRight],
  ['sidenav', 'Sidenav', PanelLeft],
] as const;

export function LayoutFrame({
  framework,
  mode,
  generation,
  variant,
}: {
  framework: 'angular' | 'react';
  mode: string;
  generation: number;
  variant?: string;
}) {
  const workspace = useContext(WebsiteWorkspaceLayoutContext);
  return (
    <div className="chat-layout-stage">
      {workspace?.activeToken !== null && (
        <iframe
          key={framework + generation}
          src="/chat-gallery/layouts.html"
          data-framework={framework}
          data-layout={mode}
          data-variant={variant}
          title={`${
            framework === 'angular' ? 'Angular' : 'React'
          } chat layouts · Trip planner`}
        />
      )}
    </div>
  );
}

export function ChatLayoutDemo({
  framework,
  children,
}: {
  framework: 'angular' | 'react';
  children?: ReactNode;
}) {
  const name = useId();
  const [mode, setMode] = useState('sidebar');
  const [generation, reset] = useState(0);
  const snippet = Children.toArray(children).find(
    (child) =>
      isValidElement<{ 'data-layout': string }>(child) &&
      child.props['data-layout'] === mode
  );
  const run = !children;
  const title =
    framework === 'angular' ? 'Angular chat layouts' : 'React chat layouts';
  return (
    <div className={run ? 'chat-layout-run' : undefined}>
      <figure className="chat-overview chat-layout-demo" aria-label={title}>
        <div className="qs-bar">
          <fieldset>
            <legend className="sr-only">Chat layout</legend>
            {modes.map(([value, label, Icon]) => (
              <label key={value}>
                <input
                  type="radio"
                  name={name}
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                <Icon size={17} aria-hidden="true" />
                {label}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            data-mdx-chrome
            aria-label="Reset conversations"
            onClick={() => reset((n) => n + 1)}
          >
            <RotateCcw size={16} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
        <LayoutFrame
          framework={framework}
          mode={mode}
          generation={generation}
        />
        {snippet && <div className="chat-layout-source">{snippet}</div>}
      </figure>
    </div>
  );
}
