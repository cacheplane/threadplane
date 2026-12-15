import { expect, it } from 'vitest';
import { REACT_CANDIDATE_COMMANDS, REACT_INSTALL_GUIDE } from './installation';

it('keeps the 0.4.0 registry checks separate from the current React setup', () => {
  expect(REACT_INSTALL_GUIDE).toContain(
    '/docs/react/chat/getting-started/installation'
  );
  expect(REACT_INSTALL_GUIDE).not.toContain('npm install');
  expect(REACT_CANDIDATE_COMMANDS).toEqual({
    fake: 'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0',
    langgraph: 'npm install --save-exact @threadplane/langgraph@0.4.0',
    ag_ui: 'npm install --save-exact @threadplane/ag-ui@0.4.0',
    a2ui: 'npm install --save-exact @threadplane/a2ui@0.4.0',
  });
});
