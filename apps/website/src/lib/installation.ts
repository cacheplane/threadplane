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
