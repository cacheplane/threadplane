// Advance only after testing the published packages together in clean Angular apps.
// Workspace manifests can move ahead of npm, and npm's latest tags can disagree.
export const ANGULAR_SDK_VERSION = '0.4.0-rc.5';
export const ANGULAR_SDK_RELEASE = ANGULAR_SDK_VERSION.includes('-rc.')
  ? `${ANGULAR_SDK_VERSION} release candidate`
  : ANGULAR_SDK_VERSION;
const angular = `npm install --save-exact @threadplane/angular@${ANGULAR_SDK_VERSION}`;

export const INSTALL_COMMANDS = {
  fake: angular,
  langgraph: `${angular} @threadplane/langgraph@${ANGULAR_SDK_VERSION}`,
  ag_ui: `${angular} @threadplane/ag-ui@${ANGULAR_SDK_VERSION}`,
} as const;

export const ANGULAR_INSTALL_GUIDE = `Use the **${ANGULAR_SDK_RELEASE}** in an Angular 20–22 app. Choose one command.
npm installs the required peers. Keep the lockfile and use matching versions
of the Angular package and adapter. The npm \`latest\` tags can differ.

\`\`\`bash
# Try a simulated reply in the browser
${INSTALL_COMMANDS.fake}

# Connect LangGraph
${INSTALL_COMMANDS.langgraph}

# Connect AG-UI
${INSTALL_COMMANDS.ag_ui}
\`\`\`

\`@threadplane/angular/chat\` is an import path for \`ChatComponent\` inside
\`@threadplane/angular\`. For the older stable 0.3.7 packages and migration
steps, see the [installation guide](https://threadplane.ai/docs/angular/chat/getting-started/installation).`;

export const REACT_INSTALL_GUIDE = `[Install the React packages](https://threadplane.ai/docs/react/chat/getting-started/installation) from one checkout while we prepare 0.4.0.
Use React and React DOM ^19.2.4.
Start with [a simulated conversation](https://threadplane.ai/docs/react/getting-started/quickstart).
Then connect [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart) or [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart) by changing the session factory.`;

// Release verification only. Enable registry instructions in the guides after
// the published packages pass the consumer checks in docs/RELEASE.md.
const reactCandidate = '0.4.0';
const candidateCommand = (...packages: string[]) =>
  'npm install --save-exact ' +
  packages.map((name) => `@threadplane/${name}@${reactCandidate}`).join(' ');

export const REACT_CANDIDATE_COMMANDS = {
  fake: candidateCommand('react', 'core', 'content'),
  langgraph: candidateCommand('langgraph'),
  ag_ui: candidateCommand('ag-ui'),
  a2ui: candidateCommand('a2ui'),
} as const;
