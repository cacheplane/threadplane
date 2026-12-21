import type { ApiEntrypoint } from './api-reference-model';

/** Presentation copy only; generated API metadata remains the source of status and versions. */
const descriptions: Record<string, string> = {
  a2ui: 'Parse A2UI v0.9 message streams and resolve dynamic values.',
  'a2ui/v1': 'Create an A2UI Basic 1.0 runtime and process incoming messages.',
  'ag-ui': 'Connect Angular and React applications to agents using the AG-UI protocol.',
  angular: 'Angular bindings for agent state and runtime integration.',
  'angular/a2ui': 'Render A2UI v0.9 surfaces in Angular chat applications.',
  'angular/a2ui/v1': 'Render an A2UI Basic 1.0 surface in Angular.',
  'angular/chat': 'Conversation components for Angular applications.',
  'angular/chat/debug': 'Inspect conversation state and runtime events.',
  'angular/chat/math': 'Render LaTeX math in chat with your application KaTeX.',
  'angular/chat/threads': 'List, organize and switch conversations.',
  'angular/chat/citations': 'Show the sources a reply cites.',
  'angular/chat/select': 'Choose a value from a menu in chat, such as a model.',
  'angular/chat/overlay': 'Anchor a floating panel to an element.',
  'angular/chat/testing': 'Test utilities for conversation components.',
  'angular/markdown': 'Render Markdown content in Angular applications.',
  content: 'Shared content models and processing utilities.',
  'content/markdown': 'Process Markdown content for rendering.',
  'content/messages': 'Normalize and transform conversation messages.',
  'content/json': 'Process structured JSON content.',
  'content/a2ui': 'Process A2UI v0.9 content and surface updates.',
  'content/render-state': 'Track content state during rendering.',
  'content/testing': 'Test utilities for content processing.',
  core: 'Shared agent state, runtime, and event contracts.',
  'core/tools': 'Shared contracts and utilities for agent tools.',
  'core/decisions': 'Define model decisions and turn their answers into outcomes.',
  'core/testing': 'Test utilities for core agent contracts.',
  langgraph: 'Connect Angular and React applications to LangGraph agents.',
  'middleware/langgraph': 'Server middleware for LangGraph agent integration.',
  react: 'React hooks and providers for agent state and runtimes.',
  'react/chat': 'Conversation components for React applications.',
  'react/markdown': 'Render Markdown content in React applications.',
  'react/render': 'Render agent-generated interfaces in React.',
  'react/debug': 'Inspect React conversation state and runtime events.',
  'react/a2ui': 'Render A2UI v0.9 surfaces in React applications.',
  'react/a2ui/v1': 'Render an A2UI Basic 1.0 surface in React.',
  'angular/render': 'Render agent-generated interfaces in Angular.',
  telemetry: 'Trace agent activity and collect runtime telemetry.',
  'telemetry/browser': 'Collect telemetry in browser applications.',
  'telemetry/node': 'Collect telemetry in Node.js applications.',
  'telemetry/shared': 'Shared telemetry types and utilities.',
};

export function apiEntrypointDescription(entry: ApiEntrypoint): string {
  return descriptions[entry.id] ?? `API exports for ${entry.importPath}.`;
}
