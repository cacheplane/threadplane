'use client';

import { ChevronDown } from 'lucide-react';
import {
  INSTALL_COMMANDS,
  REACT_INSTALL_COMMANDS,
} from '../../../lib/installation';
import { useDocsFramework } from '../../../lib/use-docs-framework';
import { AngularMark, ReactMark } from '../../ui/FrameworkMarks';
import { CopyButton } from '../CopyButton';

export function AdapterInstall({
  adapter,
  name,
}: {
  adapter: 'langgraph' | 'ag-ui';
  name: string;
}) {
  const react = useDocsFramework() === 'react';
  const commands = react ? REACT_INSTALL_COMMANDS : INSTALL_COMMANDS;
  const command = commands[adapter === 'ag-ui' ? 'ag_ui' : 'langgraph'];
  const Mark = react ? ReactMark : AngularMark;

  // Keep the summary text stable so a disclosure opened before hydration
  // can be restored even when the saved framework is React.
  return (
    <details className="docs-entry-install">
      <summary
        aria-label={`${
          react ? 'React' : 'Angular'
        } install command for ${name}`}
      >
        <Mark />
        Install command
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="docs-entry-command">
        <code>{command}</code>
        <CopyButton key={command} text={command} />
      </div>
    </details>
  );
}
