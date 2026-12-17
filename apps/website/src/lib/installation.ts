// Advance only after testing the published packages together in clean Angular apps.
// Workspace manifests can move ahead of npm, and npm's latest tags can disagree.
export const ANGULAR_SDK_VERSION = '0.4.0-rc.7';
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

// Advance only after the clean React consumer passes against npm.
export const REACT_SDK_VERSION = '0.4.0-rc.7';

function reactCommands(version: string) {
  const install = (...packages: string[]) =>
    'npm install --save-exact ' +
    packages.map((name) => `@threadplane/${name}@${version}`).join(' ');

  return {
    fake: install('react', 'core', 'content'),
    langgraph: install('langgraph'),
    ag_ui: install('ag-ui'),
    a2ui: install('a2ui'),
  } as const;
}

// Verify the stable release separately before updating the public commands.
export const REACT_CANDIDATE_COMMANDS = reactCommands('0.4.0');

const react = reactCommands(REACT_SDK_VERSION);
export const REACT_INSTALL_COMMANDS = {
  fake: react.fake,
  langgraph: `${react.fake} @threadplane/langgraph@${REACT_SDK_VERSION}`,
  ag_ui: `${react.fake} @threadplane/ag-ui@${REACT_SDK_VERSION}`,
} as const;

export const REACT_INSTALL_GUIDE = `Let's start with [a simulated conversation](https://threadplane.ai/docs/react/getting-started/quickstart).
In a project with React and React DOM \`^19.2.4\`, [install the three packages](https://threadplane.ai/docs/react/chat/getting-started/installation) at the same release candidate version.

\`\`\`sh
${react.fake}
\`\`\`

Ready to connect your agent? Keep the same chat and install the adapter for your server.

\`\`\`sh
# LangGraph
${react.langgraph}

# AG-UI
${react.ag_ui}

# Add this if your agent returns A2UI surfaces
${react.a2ui}
\`\`\`

Follow the [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart) or [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart) quickstart to change the session factory.`;
