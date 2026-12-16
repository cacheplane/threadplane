import { expect, it } from 'vitest';
import { REACT_CANDIDATE_COMMANDS, REACT_INSTALL_GUIDE } from './installation';

it('pins the published React packages and keeps stable verification separate', () => {
  expect(REACT_INSTALL_GUIDE).toContain(
    '/docs/react/chat/getting-started/installation'
  );
  expect(REACT_INSTALL_GUIDE).toContain(
    'npm install --save-exact @threadplane/react@0.4.0-rc.5 @threadplane/core@0.4.0-rc.5 @threadplane/content@0.4.0-rc.5'
  );
  for (const adapter of ['langgraph', 'ag-ui', 'a2ui']) {
    expect(REACT_INSTALL_GUIDE).toContain(`npm install --save-exact @threadplane/${adapter}@0.4.0-rc.5`);
  }
  expect(REACT_INSTALL_GUIDE).not.toContain('checkout');
  expect(REACT_CANDIDATE_COMMANDS).toEqual({
    fake: 'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0',
    langgraph: 'npm install --save-exact @threadplane/langgraph@0.4.0',
    ag_ui: 'npm install --save-exact @threadplane/ag-ui@0.4.0',
    a2ui: 'npm install --save-exact @threadplane/a2ui@0.4.0',
  });
});
