#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { isEntryPoint } from './entry-point.mjs';

const SKIPPED_DIRECTORIES = new Set([
  '.git',
  '.nx',
  '.worktrees',
  'coverage',
  'dist',
  'node_modules',
  'tmp',
]);

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function* walkProjectJsonFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) {
        yield* walkProjectJsonFiles(join(directory, entry.name));
      }
      continue;
    }

    if (entry.isFile() && entry.name === 'project.json') {
      yield join(directory, entry.name);
    }
  }
}

async function findProjects(workspaceRoot) {
  const projects = new Map();

  for await (const projectJsonPath of walkProjectJsonFiles(workspaceRoot)) {
    const project = await readJson(projectJsonPath);
    if (typeof project.name === 'string') {
      projects.set(project.name, {
        name: project.name,
        root: projectJsonPath.slice(0, -'/project.json'.length),
        targets: project.targets ?? {},
      });
    }
  }

  return projects;
}

async function getPackageForProject(workspaceRoot, project) {
  const packageJsonPath = join(project.root, 'package.json');
  const packageJson = await readJson(packageJsonPath);

  return {
    packageJson,
    packageJsonPath,
    packageName: packageJson.name,
    projectName: project.name,
    version: packageJson.version,
  };
}

function normalizeTag(tag) {
  if (!tag) {
    return undefined;
  }

  return tag.replace(/^refs\/tags\//, '');
}

/**
 * The npm dist-tag a version publishes under. A prerelease (`0.4.0-rc.0`) goes
 * to `next` so `latest` keeps pointing at the last full release; npm also
 * refuses to publish a prerelease without an explicit tag.
 */
export function distTagForVersion(version) {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Cannot derive an npm dist-tag from version "${version}".`);
  }

  return version.includes('-') ? 'next' : 'latest';
}

// Only rewrite shipped install commands and peer rows. The website and the repository README
// stay on the last version verified against the registry.
function packageReadme(text, file, pkg, names, sync) {
  const source = `${pkg.packageName} ${file}`;
  function pin(actual, expected) {
    if (!sync && actual !== expected) {
      throw new Error(
        `${source}: found ${actual}, expected ${expected}. Run node scripts/verify-release-versions.mjs --sync-readmes before building.`
      );
    }
    return expected;
  }

  let installsSelf = false;
  const result = text.replace(
    /^[ \t]*npm[ \t]+(?:install|i)\b(?:\\\r?\n|[^\r\n])*/gm,
    (command) =>
      command.replace(/(@threadplane\/[\w-]+)(?:@[^\s]+)?/g, (spec, name) => {
        if (!names.has(name))
          throw new Error(`${source}: unknown package ${name}`);
        if (name === pkg.packageName) installsSelf = true;
        return pin(spec, `${name}@${pkg.version}`);
      })
  );
  if (file === 'README.md' && !installsSelf)
    throw new Error(
      `${source} needs an install command for ${pkg.packageName}.`
    );
  return result.replace(
    /^(@threadplane\/[\w-]+)([ \t]+)[~^]?\d+\.\d+\.\d+\S*/gm,
    (row, name, space) => {
      const peer = pkg.packageJson.peerDependencies?.[name];
      if (!peer) throw new Error(`${source}: undeclared peer ${name}`);
      return pin(row, name + space + peer);
    }
  );
}

function checkInternalVersions(manifest, names, source, original = manifest) {
  for (const field of [
    'dependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    for (const name of names) {
      const range = manifest[field]?.[name];
      if (range !== original[field]?.[name]) {
        throw new Error(
          `${source}: ${field} ${name} differs from the source package.json.`
        );
      }
      if (range === undefined) continue;
      const version = manifest.version;
      // npm installs a dependency on its own, so it must be this release too.
      const allowed =
        manifest.name === '@threadplane/react' || field === 'dependencies'
          ? [version]
          : [version, '^' + version, '~' + version];
      if (!allowed.includes(range)) {
        throw new Error(
          `${source}: ${field} ${name} uses ${range}, expected the release version ${version}.`
        );
      }
    }
  }
}

async function checkTarball(workspaceRoot, pkg, readmes, names) {
  const root = join(
    workspaceRoot,
    'dist',
    relative(workspaceRoot, dirname(pkg.packageJsonPath))
  );
  const temporary = await mkdtemp(join(tmpdir(), 'threadplane-release-'));
  try {
    const [pack] = JSON.parse(
      execFileSync(
        'npm',
        [
          'pack',
          root,
          '--ignore-scripts',
          '--json',
          '--pack-destination',
          temporary,
        ],
        { cwd: temporary, encoding: 'utf8' }
      )
    );
    const archive = join(temporary, pack.filename);
    const read = (file) =>
      execFileSync('tar', ['-xOzf', archive, 'package/' + file], {
        encoding: 'utf8',
      });
    const manifest = JSON.parse(read('package.json'));
    if (manifest.name !== pkg.packageName || manifest.version !== pkg.version) {
      throw new Error(
        `${pack.filename} package.json: expected ${pkg.packageName}@${pkg.version}, found ${manifest.name}@${manifest.version}.`
      );
    }
    checkInternalVersions(manifest, names, pack.filename, pkg.packageJson);
    const files = new Set(pack.files.map(({ path }) => path));
    for (const [file, text] of readmes) {
      if (!files.has(file) || read(file) !== text) {
        throw new Error(
          `${pack.filename}: packed ${file} missing or different from the verified source. Rebuild ${pkg.projectName}.`
        );
      }
    }
    // A builder can emit additional copies, such as telemetry/browser/README.md.
    for (const file of files) {
      if (/\/README\.md$/i.test(file) && !readmes.has(file))
        packageReadme(read(file), file, pkg, names, false);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function verifyReleaseVersions({
  workspaceRoot = process.cwd(),
  groupName = 'publishable',
  expectedTag,
  syncReadmes = false,
  packed = false,
} = {}) {
  if (syncReadmes && packed) {
    throw new Error(
      'Sync READMEs before building, then run --packed separately.'
    );
  }
  const nxJson = await readJson(join(workspaceRoot, 'nx.json'));
  const releaseGroup = nxJson.release?.groups?.[groupName];

  if (!releaseGroup) {
    throw new Error(
      `Release group "${groupName}" is not configured in nx.json.`
    );
  }

  if (releaseGroup.projectsRelationship !== 'fixed') {
    throw new Error(
      `Release group "${groupName}" must use projectsRelationship "fixed" for atomic releases.`
    );
  }

  const projectNames = releaseGroup.projects;
  if (!Array.isArray(projectNames) || projectNames.length === 0) {
    throw new Error(`Release group "${groupName}" does not list any projects.`);
  }

  const projects = await findProjects(workspaceRoot);
  const releaseProjectNames = new Set(projectNames);
  const omittedPublicPackages = [];

  for (const project of projects.values()) {
    let packageInfo;

    try {
      packageInfo = await getPackageForProject(workspaceRoot, project);
    } catch (error) {
      if (error?.code === 'ENOENT') {
        continue;
      }
      throw error;
    }

    if (
      packageInfo.packageJson.private !== true &&
      typeof packageInfo.packageName === 'string' &&
      packageInfo.packageName.startsWith('@threadplane/') &&
      project.targets['nx-release-publish'] &&
      !releaseProjectNames.has(project.name)
    ) {
      omittedPublicPackages.push(packageInfo.packageName);
    }
  }

  if (omittedPublicPackages.length > 0) {
    omittedPublicPackages.sort((a, b) => a.localeCompare(b));
    throw new Error(
      omittedPublicPackages
        .map(
          (packageName) =>
            `Public package ${packageName} is not included in release group "${groupName}".`
        )
        .join('\n')
    );
  }

  const packages = [];

  for (const projectName of projectNames) {
    const project = projects.get(projectName);
    if (!project) {
      throw new Error(
        `Release project "${projectName}" does not have a project.json.`
      );
    }

    const packageInfo = await getPackageForProject(workspaceRoot, project);
    const publishRoot =
      project.targets['nx-release-publish']?.options?.packageRoot;

    if (publishRoot !== 'dist/{projectRoot}') {
      throw new Error(
        `Release project "${projectName}" must publish from dist/{projectRoot}.`
      );
    }

    if (packageInfo.packageJson.private === true) {
      throw new Error(
        `Release project "${projectName}" points at private package ${relative(
          workspaceRoot,
          packageInfo.packageJsonPath
        )}.`
      );
    }

    if (
      typeof packageInfo.packageName !== 'string' ||
      typeof packageInfo.version !== 'string'
    ) {
      throw new Error(
        `Release project "${projectName}" must have package name and version in ${relative(
          workspaceRoot,
          packageInfo.packageJsonPath
        )}.`
      );
    }

    packages.push(packageInfo);
  }

  packages.sort((a, b) => a.packageName.localeCompare(b.packageName));

  const versions = new Set(packages.map((pkg) => pkg.version));
  if (versions.size !== 1) {
    const packageList = packages
      .map((pkg) => `  - ${pkg.packageName}: ${pkg.version}`)
      .join('\n');

    throw new Error(
      `Release group "${groupName}" must publish atomically with one uniform version.\n${packageList}`
    );
  }

  const [version] = versions;
  const tag = normalizeTag(expectedTag);

  if (tag && tag !== `v${version}`) {
    throw new Error(
      `Release tag ${tag} does not match package version ${version}.`
    );
  }

  const names = new Set(packages.map((pkg) => pkg.packageName));
  if (names.size !== packages.length)
    throw new Error('Release group has duplicate package names.');
  const updates = new Map();
  for (const pkg of packages) {
    checkInternalVersions(pkg.packageJson, names, pkg.packageJsonPath);
    const readmes = new Map();
    const guides = (pkg.packageJson.files ?? []).filter((file) =>
      /^[\w/-]+\/README\.md$/i.test(file)
    );
    for (const file of ['README.md', ...guides]) {
      const path = join(dirname(pkg.packageJsonPath), file);
      const readme = await readFile(path, 'utf8');
      const updated = packageReadme(readme, file, pkg, names, syncReadmes);
      if (updated !== readme) updates.set(path, updated);
      readmes.set(file, readme);
    }
    if (packed) await checkTarball(workspaceRoot, pkg, readmes, names);
  }
  // Validate the entire group before changing any files.
  for (const [path, text] of updates) await writeFile(path, text);
  return { version, packages: [...names] };
}

function parseArgs(argv) {
  const options = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--group') {
      options.groupName = argv[index + 1];
      index += 1;
    } else if (arg === '--tag') {
      options.expectedTag = argv[index + 1];
      index += 1;
    } else if (arg === '--dist-tag') {
      options.printDistTag = true;
    } else if (arg === '--sync-readmes') {
      options.syncReadmes = true;
    } else if (arg === '--packed') {
      options.packed = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const { printDistTag, ...options } = parseArgs(process.argv.slice(2));
    const result = await verifyReleaseVersions(options);
    if (printDistTag) {
      // Only the tag, so a workflow step can capture stdout.
      console.log(distTagForVersion(result.version));
    } else {
      console.log(
        `Release group "${options.groupName ?? 'publishable'}" is atomic at ${
          result.version
        }: ${result.packages.join(', ')}`
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
