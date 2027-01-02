// Advance only after testing the published packages together in clean Angular apps.
// Workspace manifests can move ahead of npm, and npm's latest tags can disagree.
export const ANGULAR_SDK_VERSION = '0.4.0';
export const ANGULAR_SDK_RELEASE = ANGULAR_SDK_VERSION.includes('-rc.')
  ? `${ANGULAR_SDK_VERSION} release candidate`
  : ANGULAR_SDK_VERSION;
const angular = `npm install --save-exact @threadplane/angular@${ANGULAR_SDK_VERSION}`;

export const INSTALL_COMMANDS = {
  fake: angular,
  langgraph: `${angular} @threadplane/langgraph@${ANGULAR_SDK_VERSION}`,
  ag_ui: `${angular} @threadplane/ag-ui@${ANGULAR_SDK_VERSION}`,
} as const;

export const ANGULAR_INSTALL_GUIDE = `In your Angular 20–22 app, choose one command to install Threadplane **${ANGULAR_SDK_RELEASE}**.
npm installs the required peers. Keep the Angular package and your adapter at the same version and commit your lockfile.

\`\`\`bash
# Try a simulated reply in the browser
${INSTALL_COMMANDS.fake}

# Connect LangGraph
${INSTALL_COMMANDS.langgraph}

# Connect AG-UI
${INSTALL_COMMANDS.ag_ui}
\`\`\`

\`@threadplane/angular/chat\` is an import path for \`ChatComponent\` inside
\`@threadplane/angular\`. Upgrading from 0.3.7? Follow the
[Angular migration guide](https://threadplane.ai/docs/angular/chat/migrations/upgrading).`;

// Advance only after the clean React consumer passes against npm.
export const REACT_SDK_VERSION = '0.4.0';

function installExact(version: string, ...packages: string[]) {
  return 'npm install --save-exact ' +
    packages.map((name) => `@threadplane/${name}@${version}`).join(' ');
}

// These examples use APIs that are not in the stable SDK.
export const UI_CANDIDATE_VERSION = '0.5.0-rc.11';
export const ANSWER_UI_PREVIEW_GUIDE = `## Answer UI preview

For interactive answers in Angular or React, pin the Threadplane SDK packages together at ${UI_CANDIDATE_VERSION}. Use \`@threadplane/answer-ui@${UI_CANDIDATE_VERSION}\` for the local compiler and replay CLI.

To integrate an existing agent, use \`@threadplane/middleware@0.2.0-rc.2\` for TypeScript or \`threadplane-middleware==0.4.0rc3\` for Python. Keep control edits local until the user opts in and you verify the receiver and worker. See https://threadplane.ai/docs/shared/middleware/guides/answer-ui.`;

export const UI_CANDIDATE_COMMANDS = {
  angular: {
    'answer-ui': installExact(UI_CANDIDATE_VERSION, 'angular', 'core', 'content'),
    a2ui: installExact(UI_CANDIDATE_VERSION, 'angular', 'a2ui'),
  },
  react: {
    'answer-ui': installExact(UI_CANDIDATE_VERSION, 'react', 'core', 'content'),
    a2ui: installExact(UI_CANDIDATE_VERSION, 'react', 'core', 'content', 'a2ui'),
  },
} as const;

function reactCommands(version: string) {
  return {
    fake: installExact(version, 'react', 'core', 'content'),
    langgraph: installExact(version, 'langgraph'),
    ag_ui: installExact(version, 'ag-ui'),
    a2ui: installExact(version, 'a2ui'),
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
In a project with React and React DOM \`^19.2.4\`, [install the three packages](https://threadplane.ai/docs/react/chat/getting-started/installation) at the same version.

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
