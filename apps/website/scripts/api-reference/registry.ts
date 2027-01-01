import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import type {
  ApiEntrypoint,
  ApiFramework,
} from '../../src/lib/api-reference-model';

export interface SdkEntrypoint extends ApiEntrypoint {
  source: string;
  allowEmpty?: boolean;
}
const definitions: [string, ApiFramework, string, 'development'?][] = [
  ['a2ui', 'shared', 'src/index.ts'],
  ['a2ui/v1', 'shared', 'src/v1/index.ts'],
  ['a2ui/foundation', 'shared', 'src/foundation/index.ts'],
  ['ag-ui', 'shared', 'src/public-api.ts'],
  ['angular', 'angular', 'src/public-api.ts'],
  ['angular/chat', 'angular', 'chat/src/public-api.ts'],
  ['angular/chat/a2ui', 'angular', 'chat/a2ui/public-api.ts'],
  ['angular/a2ui', 'angular', 'a2ui/public-api.ts'],
  ['angular/a2ui/v1', 'angular', 'a2ui/v1/public-api.ts'],
  ['angular/a2ui/foundation', 'angular', 'a2ui/foundation/public-api.ts'],
  ['angular/chat/debug', 'angular', 'chat/debug/public-api.ts'],
  ['angular/chat/math', 'angular', 'chat/math/public-api.ts'],
  ['angular/chat/citations', 'angular', 'chat/citations/public-api.ts'],
  ['angular/chat/threads', 'angular', 'chat/threads/public-api.ts'],
  ['angular/chat/overlay', 'angular', 'chat/overlay/public-api.ts'],
  ['angular/chat/select', 'angular', 'chat/select/public-api.ts'],
  ['angular/chat/testing', 'angular', 'chat/testing/public-api.ts'],
  ['angular/markdown', 'angular', 'markdown/src/public-api.ts'],
  ['angular/render', 'angular', 'render/src/public-api.ts'],
  ['angular/testing', 'angular', 'testing/src/public-api.ts'],
  ['answer-ui', 'shared', 'src/index.ts'],
  ['answer-ui/angular', 'angular', 'src/angular.ts'],
  ['answer-ui/angular/chat', 'angular', 'src/angular-chat.ts'],
  ['answer-ui/compiler', 'shared', 'src/compiler-api.ts'],
  ['answer-ui/control-replay', 'backend', 'src/control-replay.ts', 'development'],
  ['answer-ui/effect', 'shared', 'src/effect.ts'],
  ['answer-ui/effects', 'shared', 'src/effects.ts'],
  ['answer-ui/messages', 'shared', 'src/messages.ts'],
  ['answer-ui/react', 'react', 'src/react.ts'],
  ['answer-ui/react/chat', 'react', 'src/react-chat.ts'],
  ['answer-ui/tables', 'shared', 'src/tables.ts'],
  ['content', 'shared', 'src/index.ts'],
  ...['markdown', 'messages', 'message-parts', 'json', 'a2ui', 'render-state', 'testing'].map(
    (name) =>
      [`content/${name}`, 'shared', `src/${name}/index.ts`] as [
        string,
        ApiFramework,
        string
      ]
  ),
  ['core', 'shared', 'src/index.ts'],
  ['core/tools', 'shared', 'src/tools/index.ts'],
  ['core/decisions', 'shared', 'src/decisions/index.ts'],
  ['core/testing', 'shared', 'src/testing/index.ts'],
  ['langgraph', 'shared', 'src/public-api.ts'],
  ['middleware/answer-ui', 'backend', 'src/answer-ui/index.ts'],
  ['middleware/answer-ui/receiver', 'backend', 'src/answer-ui/receiver/index.ts'],
  ['middleware/answer-ui/testing', 'backend', 'src/answer-ui/testing.ts'],
  ['middleware/langgraph', 'backend', 'src/langgraph/index.ts'],
  ['react', 'react', 'src/index.ts'],
  ['react/a2ui/v1', 'react', 'src/a2ui/v1/index.tsx'],
  ['react/a2ui/foundation', 'react', 'src/a2ui/foundation/index.tsx'],
  ...['chat', 'markdown', 'render', 'debug', 'a2ui'].map(
    (name) =>
      [`react/${name}`, 'react', `src/${name}/index.ts`] as [
        string,
        ApiFramework,
        string
      ]
  ),
  ['telemetry', 'shared', 'src/index.ts'],
  ['telemetry/browser', 'angular', 'src/browser/public-api.ts'],
  ['telemetry/node', 'backend', 'src/node/index.ts'],
  ['telemetry/shared', 'shared', 'src/shared/public-api.ts'],
];
const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..'
);
export const SDK_ENTRYPOINTS: SdkEntrypoint[] = definitions.map(
  ([id, framework, source, status]) => {
    const project = id.split('/')[0];
    const manifest = JSON.parse(
      fs.readFileSync(
        path.join(workspace, 'libs', project, 'package.json'),
        'utf8'
      )
    );
    const docLibrary = [
      'angular/chat',
      'angular/chat/a2ui',
      'angular/chat/debug',
      'angular/chat/math',
      'angular/chat/citations',
      'angular/chat/threads',
      'angular/chat/overlay',
      'angular/chat/select',
      'angular/chat/testing',
      'angular/markdown',
      'react/chat',
      'react/markdown',
      'react/debug',
    ].includes(id)
      ? 'chat'
      : id === 'react/render' || id === 'angular/render'
      ? 'render'
      : [
          'react/a2ui/foundation',
          'angular/a2ui/foundation',
          'react/a2ui',
          'angular/a2ui',
          'react/a2ui/v1',
          'angular/a2ui/v1',
        ].includes(id)
      ? 'a2ui'
      : project;
    return {
      id,
      project,
      framework,
      source: `libs/${project}/${source}`,
      importPath: `@threadplane/${id}`,
      packageName: manifest.name,
      version: manifest.version,
      status: status ?? (manifest.private ? 'development' : 'published'),
      docLibrary,
      ...(['content', 'content/testing', 'core/testing'].includes(id)
        ? { allowEmpty: true }
        : {}),
    };
  }
);

// Entry points another documented entry re-exports in full, by import path
// and source. Their symbols are documented once, under the re-exporting entry.
const REEXPORTED_ENTRIES: Readonly<Record<string, string>> = {
  '@threadplane/telemetry/browser/development':
    'libs/telemetry/src/browser/development/public-api.ts',
  '@threadplane/angular/render/registry':
    'libs/angular/render/registry/public-api.ts',
  '@threadplane/angular/render/deferred':
    'libs/angular/render/deferred/public-api.ts',
  '@threadplane/angular/chat/debug/inspectors':
    'libs/angular/chat/debug/inspectors-api.ts',
  '@threadplane/angular/chat/shared':
    'libs/angular/chat/shared/public-api.ts',
  '@threadplane/angular/chat/answer-ui':
    'libs/angular/chat/answer-ui/public-api.ts',
};
const EXCLUDED_ENTRY_SOURCES = new Set(Object.values(REEXPORTED_ENTRIES));
/** The re-exported entry points, which the API generator resolves to source. */
export function reexportedEntries(): Readonly<Record<string, string>> {
  return REEXPORTED_ENTRIES;
}
/** Assets and install implementation exports are intentionally outside TypeScript reference. */
export const EXCLUDED_EXPORTS = new Set([
  'a2ui/package.json',
  // Runtime assets added to the published manifest by build-package.mts.
  'answer-ui/worker.js',
  'answer-ui/engine.wasm',
  'answer-ui/quickjs-8m.wasm',
  // The development runtime alone; `telemetry/browser` re-exports and
  // documents every symbol it has.
  'telemetry/browser/development',
  // The render engine's registries and state store; `angular/render` re-exports
  // and documents every symbol it has.
  'angular/render/registry',
  // An internal entry point: chat loads the renderer on demand through it.
  'angular/render/deferred',
  // Internal inspector components loaded when the Devtools panel opens.
  'angular/chat/debug/inspectors',
  // Internal: what chat loads to show the interactive blocks of an answer.
  'angular/chat/answer-ui',
  // Internal: what chat shares with the entry points it loads on demand;
  // `angular/chat` re-exports and documents what is public.
  'angular/chat/shared',
  'ag-ui/development-install',
  'angular/development-install',
  'langgraph/development-install',
  'angular/chat/styles.css',
  'angular/chat/themes/default-dark.css',
  'angular/chat/themes/default-light.css',
  'angular/chat/themes/material-dark.css',
  'angular/chat/themes/material-light.css',
  'angular/chat/themes/threadplane.css',
  'react/chat/styles.css',
  'react/chat/themes/threadplane.css',
  'react/render/styles.css',
  'react/debug/styles.css',
  'react/a2ui/styles.css',
  'react/a2ui/foundation/styles.css',
  'react/a2ui/themes/default-light.css',
  'react/a2ui/themes/default-dark.css',
  'react/a2ui/themes/material-light.css',
  'react/a2ui/themes/material-dark.css',
  'middleware/README.md',
  'telemetry/README.md',
]);
function json(file: string) {
  const result = ts.readConfigFile(file, ts.sys.readFile);
  if (result.error) throw new Error(`Invalid registry configuration: ${file}`);
  return result.config;
}
export function validateRegistry(
  root: string,
  entries: readonly SdkEntrypoint[]
): void {
  const imports = new Map(entries.map((entry) => [entry.importPath, entry]));
  const projects = new Set(entries.map((entry) => entry.project));
  if (
    imports.size !== entries.length ||
    new Set(entries.map((entry) => entry.id)).size !== entries.length
  )
    throw new Error('Duplicate API registry entry');
  for (const dir of fs.readdirSync(path.join(root, 'libs'))) {
    const projectFile = path.join(root, 'libs', dir, 'project.json');
    if (!fs.existsSync(projectFile)) continue;
    const project = json(projectFile);
    if (project.tags?.includes('scope:library') && !projects.has(project.name))
      throw new Error(`Unregistered scope:library project: ${project.name}`);
  }
  const aliases = json(path.join(root, 'tsconfig.base.json')).compilerOptions
    .paths;
  for (const project of projects) {
    const base = path.join(root, 'libs', project);
    const manifest = json(path.join(base, 'package.json'));
    for (const [key, value] of Object.entries(manifest.exports ?? {})) {
      const id = `${project}${key === '.' ? '' : key.slice(1)}`;
      if (EXCLUDED_EXPORTS.has(id)) continue;
      const hasTypes = (entry: unknown): boolean =>
        !!entry &&
        typeof entry === 'object' &&
        Object.entries(entry).some(
          ([name, child]) => name === 'types' || hasTypes(child)
        );
      // Answer UI exports source files in the workspace and declarations on npm.
      const sourceExport =
        typeof value === 'string' && /^\.\/.+\.tsx?$/.test(value);
      if (!sourceExport && !hasTypes(value))
        throw new Error(`Unclassified asset export: ${id}`);
      const entry = imports.get(`@threadplane/${id}`);
      if (!entry) throw new Error(`Unregistered typed export: ${id}`);
      if (
        sourceExport &&
        path.resolve(base, value) !== path.resolve(root, entry.source)
      )
        throw new Error(`API entrypoint source disagrees with export: ${id}`);
    }
    const walk = (dir: string): void => {
      for (const child of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          child.isDirectory() &&
          !['node_modules', '.install-collector', 'dist'].includes(child.name)
        )
          walk(path.join(dir, child.name));
        if (child.name !== 'ng-package.json') continue;
        const configFile = path.join(dir, child.name);
        const config = json(configFile);
        const source = path.relative(
          root,
          path.resolve(dir, config.lib.entryFile)
        );
        if (
          !EXCLUDED_ENTRY_SOURCES.has(source) &&
          !entries.some((entry) => entry.source === source)
        )
          throw new Error(`Unregistered Angular entrypoint: ${source}`);
      }
    };
    walk(base);
    for (const [alias, paths] of Object.entries(aliases) as [
      string,
      string[]
    ][]) {
      if (
        (alias === manifest.name || alias.startsWith(`${manifest.name}/`)) &&
        !imports.has(alias) &&
        !EXCLUDED_EXPORTS.has(alias.slice('@threadplane/'.length))
      )
        throw new Error(
          `Unregistered SDK path alias: ${alias} (${paths.join(', ')})`
        );
    }
  }
  for (const entry of entries) {
    if (!fs.existsSync(path.join(root, entry.source)))
      throw new Error(
        `Missing API entrypoint ${entry.importPath}: ${entry.source}`
      );
    if (
      aliases[entry.importPath] &&
      !aliases[entry.importPath].includes(entry.source)
    )
      throw new Error(
        `API entrypoint source disagrees with alias: ${entry.importPath}`
      );
  }
}
