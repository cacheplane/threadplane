import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { capabilities } from '@threadplane/cockpit-registry';

type LangGraphManifest = {
  graphs: Record<string, string>;
  dependencies?: string[];
  env?: string;
  python_version?: string;
};

const rootDir = process.cwd();
const deploymentDir = resolve(rootDir, 'deployments/shared-dev');
const outputPath = resolve(deploymentDir, 'langgraph.json');
const stagedDependenciesDir = resolve(deploymentDir, 'deps');

const readManifest = (filePath: string): LangGraphManifest => JSON.parse(readFileSync(filePath, 'utf8')) as LangGraphManifest;
const toDeploymentPath = (dependencyRoot: string, entrypoint: string): string => {
  const normalizedEntrypoint = entrypoint.startsWith('./') ? entrypoint.slice(2) : entrypoint;
  return `${dependencyRoot}/${normalizedEntrypoint}`;
};

const graphs: Record<string, string> = {};
const dependencies = new Set<string>();
const stagedDependencyRoots = new Map<string, string>();
const addGraph = (name: string, path: string): void => {
  const existing = graphs[name];
  if (existing && existing !== path) {
    throw new Error(`Conflicting graph path for ${name}: ${existing} !== ${path}`);
  }
  graphs[name] = path;
};

const stageDependency = (sourceRoot: string, alias: string): string => {
  const existing = stagedDependencyRoots.get(sourceRoot);
  if (existing) {
    return existing;
  }

  const sourceDir = resolve(rootDir, sourceRoot);
  const stagedDir = resolve(stagedDependenciesDir, alias);
  const excluded = new Set(['.venv', '__pycache__'].map(dir => resolve(sourceDir, dir)));
  if (sourceDir === resolve(rootDir, 'examples/chat/python')) {
    // Historical selection policies and evaluation prompts stay local to the benchmark.
    excluded.add(resolve(sourceDir, 'scripts'));
    excluded.add(resolve(sourceDir, 'tests'));
  }
  cpSync(sourceDir, stagedDir, { recursive: true, filter: source => !excluded.has(source) });

  // Every dep ships a `src/` package and they must all merge as PEP 420
  // namespace portions on the deployment's sys.path. A single
  // `src/__init__.py` turns that dep's `src` into a REGULAR package which
  // wins exclusively, so every other dep's `from src.x import ...` raises
  // ModuleNotFoundError at startup and the whole revision fails to deploy
  // (this exact failure shipped in #642 and broke deploys from Aug 7).
  const initPy = resolve(stagedDir, 'src/__init__.py');
  if (existsSync(initPy)) {
    throw new Error(
      `${sourceRoot}/src/__init__.py breaks the shared deployment's namespace-package merge — delete it (deps' src dirs must be namespace packages)`,
    );
  }

  const relativePath = `./deps/${alias}`;
  stagedDependencyRoots.set(sourceRoot, relativePath);
  dependencies.add(relativePath);
  return relativePath;
};

rmSync(stagedDependenciesDir, { recursive: true, force: true });
mkdirSync(stagedDependenciesDir, { recursive: true });

for (const capability of capabilities) {
  if (!capability.pythonDir || capability.product === 'ag-ui' || capability.product === 'runtimes') {
    // No-Python caps have nothing to deploy. AG-UI and runtimes caps DO have
    // a pythonDir (uvicorn AG-UI FastAPI apps) but deploy to Railway via
    // generate-ag-ui-deployment-config.ts — they ship no langgraph.json.
    continue;
  }
  const manifestPath = resolve(rootDir, capability.pythonDir, 'langgraph.json');
  const manifest = readManifest(manifestPath);
  if (!manifest.graphs) {
    throw new Error(`Missing graphs in ${manifestPath}`);
  }
  const stagedDependencyRoot = stageDependency(capability.pythonDir, capability.id);

  for (const [graphName, entrypoint] of Object.entries(manifest.graphs)) {
    addGraph(graphName, toDeploymentPath(stagedDependencyRoot, entrypoint));
  }
}

// Extra Python deployments NOT in the cockpit capability registry.
// These have no Angular project / port — only a backend graph aggregated
// into the shared cockpit-dev assistant.
const extraPythonDeployments: ReadonlyArray<{ pythonDir: string; alias: string }> = [
  { pythonDir: 'examples/chat/python', alias: 'examples-chat' },
];

for (const extra of extraPythonDeployments) {
  const manifestPath = resolve(rootDir, extra.pythonDir, 'langgraph.json');
  const extraManifest = readManifest(manifestPath);
  if (!extraManifest.graphs) {
    throw new Error(`Missing graphs in ${manifestPath}`);
  }
  const stagedDependencyRoot = stageDependency(extra.pythonDir, extra.alias);
  for (const [graphName, entrypoint] of Object.entries(extraManifest.graphs)) {
    addGraph(graphName, toDeploymentPath(stagedDependencyRoot, entrypoint));
  }
}

const streamingManifestPath = resolve(rootDir, 'cockpit/langgraph/streaming/python/langgraph.json');
const streamingManifest = readManifest(streamingManifestPath);
if (!streamingManifest.graphs) {
  throw new Error(`Missing graphs in ${streamingManifestPath}`);
}

const manifest: LangGraphManifest = {
  graphs,
  dependencies: [...dependencies].sort(),
  python_version: streamingManifest.python_version ?? '3.12',
  env: streamingManifest.env ?? '.env',
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Generated ${outputPath} with ${Object.keys(graphs).length} graphs`);
