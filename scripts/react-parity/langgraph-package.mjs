import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import ts from 'typescript';
import { satisfies, validRange } from 'semver';
import {
  installFootprint,
  runConsumer,
  localDependencyProjects,
} from './verify-packages.mjs';

// The real package: its root is `src/public-api`, its manifest is the one in
// `libs/langgraph/package.json`, and nothing in it may import a UI framework.
const entry = 'src/public-api';
const langGraphPackage = Object.freeze({
  name: '@threadplane/langgraph',
  project: 'langgraph',
  peers: ['@langchain/core', '@langchain/langgraph-sdk', '@threadplane/core'],
  imports: [
    '@threadplane/core',
    '@threadplane/core/tools',
    '@langchain/langgraph-sdk',
  ],
  typeOnlyImports: [],
  libraries: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.esnext.disposable.d.ts'],
});
export const inertInstallBridge = Object.freeze({
  'development-install.mjs': 'export const installationToken = null;\n',
  'development-install.d.ts':
    'export declare const installationToken: string | null;\n',
});
const testSource = /(?:\.(?:spec|test|type-test)\.ts$|(?:^|\/)testing\/)/;
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');
export function candidateCompilerOptions(options) {
  return {
    ...options,
    lib: [
      ...new Set([...(options.lib ?? ['ES2022', 'DOM']), 'ESNext.Disposable']),
    ],
  };
}
export function filesIn(directory) {
  return readdirSync(directory)
    .flatMap((name) => {
      const path = join(directory, name);
      assert.equal(
        lstatSync(path).isSymbolicLink(),
        false,
        'candidate files cannot be symlinks'
      );
      return lstatSync(path).isDirectory() ? filesIn(path) : [path];
    })
    .sort();
}
export function fileHashes(directory) {
  return filesIn(directory).map((path) => ({
    path: relative(directory, path),
    sha256: sha256(readFileSync(path)),
  }));
}

/** Read the actual selected tarballs, never a registry or workspace substitute. */
export function localArtifactRecords(tarballs) {
  const temporary = mkdtempSync(join(tmpdir(), 'candidate-artifacts-'));
  try {
    const records = Object.fromEntries(
      Object.entries(tarballs).map(([name, specifier], index) => {
        assert.match(
          specifier,
          /^file:.*\.tgz$/,
          `${name} requires a local tarball`
        );
        const directory = join(temporary, String(index));
        mkdirSync(directory);
        execFileSync('tar', ['-xzf', specifier.slice(5), '-C', directory]);
        const unpacked = join(directory, 'package');
        const manifest = JSON.parse(
          readFileSync(join(unpacked, 'package.json'), 'utf8')
        );
        assert.equal(manifest.name, name, 'Selected tarball identity');
        return [name, { manifest, files: fileHashes(unpacked) }];
      })
    );
    localDependencyProjects(
      Object.keys(records).map((name) => name.slice('@threadplane/'.length)),
      (project) => records[`@threadplane/${project}`]?.manifest
    );
    return records;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export function assertInstalledArtifacts(consumer, expected) {
  for (const [name, files] of Object.entries(expected)) {
    const directory = join(consumer, 'node_modules', name);
    assert.ok(existsSync(directory), `Missing installed ${name}`);
    assert.equal(
      lstatSync(directory).isSymbolicLink(),
      false,
      'Installed package cannot be a link'
    );
    assert.deepEqual(
      fileHashes(directory),
      files,
      `Installed ${name} bytes equal its unpacked tarball`
    );
  }
  return expected;
}

export function assertLocalResolutions(consumer, lock, tarballs) {
  for (const [path, pkg] of Object.entries(lock.packages ?? {})) {
    const name = path.split('node_modules/').at(-1);
    if (!tarballs[name]) continue;
    assert.equal(pkg.link, undefined, `${name} cannot be a link`);
    assert.match(
      pkg.resolved ?? '',
      /^file:.*\.tgz$/,
      `${name} must resolve to its local tarball`
    );
    assert.equal(
      realpathSync(resolve(consumer, pkg.resolved.slice(5))),
      realpathSync(tarballs[name].slice(5)),
      `${name} must resolve to the selected tarball`
    );
  }
}
/** The exports and files every backend package manifest must declare. */
export function backendPackageShape() {
  return {
    files: [
      'src/**/*.js',
      'src/**/*.d.ts',
      'src/**/*.d.ts.map',
      '.install-collector/development-install.mjs',
      '.install-collector/development-install.d.ts',
      '.install-collector/development-install.d.mts',
      'install/*.cjs',
      'LICENSE.md',
      'README.md',
    ],
    exports: {
      '.': {
        types: `./${entry}.d.ts`,
        import: `./${entry}.js`,
        default: `./${entry}.js`,
      },
      './development-install': {
        types: './.install-collector/development-install.d.ts',
        default: './.install-collector/development-install.mjs',
      },
    },
    scripts: { postinstall: 'node install/postinstall.cjs' },
  };
}
const installBridgeEdge = '../../.install-collector/development-install.mjs';
const packagedFile =
  /^(?:package\.json|README\.md|LICENSE\.md|\.install-collector\/development-install\.(?:mjs|d\.ts|d\.mts)|install\/[a-z-]+\.cjs|src\/.*\.(?:js|d\.ts|d\.ts\.map))$/;

/**
 * Checks a built or installed backend package: its publishable manifest, its
 * exact file layout, and that every module imports only the package's own
 * files, core and its SDK. A framework import fails even when a manifest
 * declares the framework.
 */
export function backendPackageViolations(directory, definition) {
  const errors = [];
  const manifest = JSON.parse(
    readFileSync(join(directory, 'package.json'), 'utf8')
  );
  const shape = backendPackageShape();
  if (
    manifest.name !== definition.name ||
    manifest.private === true ||
    manifest.type !== 'module'
  )
    errors.push('Invalid candidate identity');
  if (JSON.stringify(manifest.exports) !== JSON.stringify(shape.exports))
    errors.push('Candidate exports must point directly to the package root');
  if (JSON.stringify(manifest.files) !== JSON.stringify(shape.files))
    errors.push('Candidate files must contain only the emitted graph');
  if (
    Object.keys(manifest.peerDependencies ?? {})
      .sort()
      .join() !== [...definition.peers].sort().join()
  )
    errors.push('Forbidden candidate dependency');
  if (
    manifest.dependencies ||
    manifest.optionalDependencies ||
    manifest.peerDependenciesMeta ||
    manifest.imports ||
    JSON.stringify(manifest.scripts) !== JSON.stringify(shape.scripts)
  )
    errors.push('Unexpected candidate install metadata');
  for (const extension of ['.js', '.d.ts'])
    if (!existsSync(join(directory, entry + extension)))
      errors.push(`Missing emitted ${entry}${extension}`);
  if (!existsSync(join(directory, 'install/postinstall.cjs')))
    errors.push('Missing install/postinstall.cjs');
  for (const path of filesIn(directory)) {
    const name = relative(directory, path);
    if (
      !packagedFile.test(name) ||
      /\.(?:spec|test|type-test)\./.test(name) ||
      /(?:^|\/)testing\//.test(name)
    ) {
      errors.push(`Unexpected candidate file ${name}`);
      continue;
    }
    if (!/^src\/.*\.(?:js|d\.ts)$/.test(name)) continue;
    const source = readFileSync(path, 'utf8');
    for (const imported of ts.preProcessFile(source, true, true)
      .importedFiles) {
      const specifier = imported.fileName;
      if (!specifier.startsWith('.')) {
        const typeOnly =
          path.endsWith('.d.ts') &&
          definition.typeOnlyImports.includes(specifier) &&
          ts
            .createSourceFile(name, source, ts.ScriptTarget.Latest, true)
            .statements.filter(
              (statement) => statement.moduleSpecifier?.text === specifier
            )
            .every(
              (statement) =>
                ts.isImportDeclaration(statement) &&
                statement.importClause?.isTypeOnly
            );
        if (!definition.imports.includes(specifier) && !typeOnly)
          errors.push(`Forbidden candidate import ${specifier} in ${name}`);
        continue;
      }
      // The one edge out of `src`: the module that describes the installation
      // reads the bridge the install step rewrites, by its path in the package.
      if (
        specifier === installBridgeEdge &&
        /^src\/runtime\/development-install\.(?:js|d\.ts)$/.test(name)
      ) {
        if (!existsSync(resolve(dirname(path), specifier)))
          errors.push(`Missing install bridge ${specifier} from ${name}`);
        continue;
      }
      if (!specifier.endsWith('.js')) {
        errors.push(`Extensionless candidate edge ${name}: ${specifier}`);
        continue;
      }
      const target = resolve(dirname(path), specifier);
      if (!target.startsWith(resolve(directory, 'src') + '/')) {
        errors.push(`Escaped candidate path ${specifier}`);
        continue;
      }
      const resolved = path.endsWith('.d.ts')
        ? target.slice(0, -3) + '.d.ts'
        : target;
      if (!existsSync(resolved))
        errors.push(
          `Missing emitted ${relative(directory, resolved)} from ${name}`
        );
    }
  }
  return errors;
}
export function candidateViolations(directory) {
  return backendPackageViolations(directory, langGraphPackage);
}

/** Every source file the package compiles: all of `src`, without tests. */
export function backendPackageSources(root, project) {
  const sourceRoot = join(root, 'libs', project, 'src');
  return filesIn(sourceRoot)
    .filter(
      (path) =>
        path.endsWith('.ts') && !testSource.test(relative(sourceRoot, path))
    )
    .sort();
}

/**
 * Compiles a backend package from source into its real published layout, with
 * the manifest, README and licence from the project. Only core resolution
 * points at built declarations. The install hook is the inert contributor
 * stub: a release build ships the shared collector instead, which
 * `stageBuiltPackage` checks.
 */
export function emitBackendPackage(root, directory, definition) {
  const project = join(root, 'libs', definition.project);
  const core = join(root, 'dist/libs/core');
  assert.ok(
    existsSync(join(core, 'package.json')),
    'Build core before emitting the candidate'
  );
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: definition.libraries,
    types: [],
    strict: true,
    skipLibCheck: false,
    declaration: true,
    declarationMap: true,
    rootDir: project,
    outDir: directory,
    noEmitOnError: true,
  };
  const host = ts.createCompilerHost(options);
  host.resolveModuleNames = (names, containingFile) =>
    names.map((name) => {
      if (name === '@threadplane/core' || name === '@threadplane/core/tools')
        return {
          resolvedFileName: join(
            core,
            name.endsWith('/tools') ? 'src/tools/index.d.ts' : 'src/index.d.ts'
          ),
          extension: ts.Extension.Dts,
          isExternalLibraryImport: true,
        };
      return ts.resolveModuleName(name, containingFile, options, ts.sys)
        .resolvedModule;
    });
  const roots = backendPackageSources(root, definition.project);
  assert.ok(
    roots.includes(join(project, entry + '.ts')),
    'The package root is compiled'
  );
  const program = ts.createProgram(roots, options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => root,
      getCanonicalFileName: (name) => name,
      getNewLine: () => '\n',
    })
  );
  const sources = program
    .getSourceFiles()
    .filter(
      (file) =>
        !file.isDeclarationFile &&
        !program.isSourceFileFromExternalLibrary(file)
    );
  assert.deepEqual(
    sources
      .map((file) => file.fileName)
      .filter((path) => !roots.includes(path))
      .map((path) => relative(root, path)),
    [],
    'Candidate emits only its own package sources'
  );
  assert.equal(
    program.emit().emitSkipped,
    false,
    'Candidate JavaScript and declarations emitted'
  );
  for (const name of ['package.json', 'README.md', 'LICENSE.md'])
    copyFileSync(join(project, name), join(directory, name));
  // The inert bridge every published package carries. An install lifecycle is
  // the only writer of a token, and frozen build inputs exclude the directory.
  mkdirSync(join(directory, '.install-collector'));
  for (const [name, content] of Object.entries(inertInstallBridge))
    writeFileSync(join(directory, '.install-collector', name), content);
  mkdirSync(join(directory, 'install'));
  copyFileSync(
    join(project, 'install/postinstall.cjs'),
    join(directory, 'install/postinstall.cjs')
  );
  return {
    sources: sources
      .map((file) => ({
        path: relative(root, file.fileName),
        sha256: sha256(readFileSync(file.fileName)),
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    files: fileHashes(directory),
    diagnostics: diagnostics.length,
  };
}
export function emitCandidate(root, directory) {
  return emitBackendPackage(root, directory, langGraphPackage);
}

/**
 * Stages the package the release publishes, `dist/libs/<project>`, and proves
 * it is a current build: every compiled module and declaration equals a fresh
 * compile of the source, the manifest is the project's, and the install hook
 * is the shared collector rather than the contributor stub.
 */
export function stageBuiltBackendPackage(root, directory, definition) {
  const built = join(root, 'dist/libs', definition.project);
  assert.ok(
    existsSync(join(built, 'package.json')),
    `Build ${definition.project} before verifying its package`
  );
  cpSync(built, directory, { recursive: true });
  assert.deepEqual(backendPackageViolations(directory, definition), []);
  const fresh = mkdtempSync(join(tmpdir(), 'backend-package-fresh-'));
  try {
    const emission = emitBackendPackage(root, fresh, definition);
    const compiled = (base) =>
      fileHashes(base).filter(
        ({ path }) =>
          path === 'package.json' || /^src\/.*\.(?:js|d\.ts)$/.test(path)
      );
    assert.deepEqual(
      compiled(directory),
      compiled(fresh),
      `dist/libs/${definition.project} is stale or was not built from this source; rebuild it`
    );
    for (const [name, content] of Object.entries(inertInstallBridge))
      assert.equal(
        readFileSync(join(directory, '.install-collector', name), 'utf8'),
        content,
        'A built package never carries an installation token'
      );
    const hook = readFileSync(join(directory, 'install/postinstall.cjs'));
    assert.deepEqual(
      hook,
      readFileSync(join(root, 'libs/telemetry/install/postinstall.cjs')),
      'A built package ships the shared install hook'
    );
    return { ...emission, files: fileHashes(directory) };
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
}
export function stageBuiltPackage(root, directory) {
  return stageBuiltBackendPackage(root, directory, langGraphPackage);
}

export function packBackendPackage(directory, destination, violations, label) {
  assert.deepEqual(violations(directory), []);
  const [packed] = JSON.parse(
    runConsumer(
      'npm',
      [
        'pack',
        directory,
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        destination,
      ],
      destination
    )
  );
  const tarball = join(destination, packed.filename);
  const unpacked = join(destination, label);
  mkdirSync(unpacked);
  execFileSync('tar', ['-xzf', tarball, '-C', unpacked]);
  assert.deepEqual(violations(join(unpacked, 'package')), []);
  assert.deepEqual(
    fileHashes(join(unpacked, 'package')),
    fileHashes(directory),
    'tarball retains every packaged file exactly'
  );
  return {
    tarball,
    sha256: sha256(readFileSync(tarball)),
    files: packed.files.map((file) => file.path).sort(),
  };
}
export function packCandidate(directory, destination) {
  return packBackendPackage(
    directory,
    destination,
    candidateViolations,
    'unpacked-candidate'
  );
}

// A version-qualified override only relaxes the matching declared edge.
export function effectiveRange(overrides, name, range) {
  return overrides[`${name}@${range}`] ?? overrides[name] ?? range;
}

/** Resolve dependencies where the lock actually placed them, including nested SDK vendors. */
export function lockedVendorGraph(
  lock,
  seeds = ['@langchain/langgraph-sdk', '@langchain/core'],
  effectiveRanges = {},
  localManifests = {}
) {
  const packages = {
    ...lock.packages,
    ...Object.fromEntries(
      Object.entries(localManifests).map(([name, manifest]) => [
        `node_modules/${name}`,
        manifest,
      ])
    ),
  };
  const todo = seeds.map((name) => `node_modules/${name}`),
    seen = new Map();
  const resolveDependency = (owner, name) => {
    let parent = owner;
    while (parent) {
      const path = `${parent}/node_modules/${name}`;
      if (packages[path]) return path;
      const index = parent.lastIndexOf('/node_modules/');
      parent = index < 0 ? '' : parent.slice(0, index);
    }
    assert.ok(
      packages[`node_modules/${name}`],
      `Missing locked dependency ${name} of ${owner}`
    );
    return `node_modules/${name}`;
  };
  while (todo.length) {
    const path = todo.shift();
    if (seen.has(path)) continue;
    const pkg = packages[path];
    assert.ok(pkg, `Missing locked vendor ${path}`);
    const edges = {
      ...pkg.dependencies,
      ...Object.fromEntries(
        Object.entries(pkg.peerDependencies ?? {}).filter(
          ([name]) => !pkg.peerDependenciesMeta?.[name]?.optional
        )
      ),
    };
    const dependencies = Object.fromEntries(
      Object.entries(edges).map(([name, range]) => {
        const target = resolveDependency(path, name),
          dependency = packages[target];
        const expected = effectiveRange(effectiveRanges, name, range);
        assert.ok(
          satisfies(dependency.version, expected),
          `Locked ${target}@${dependency.version} must satisfy ${expected}`
        );
        todo.push(target);
        return [name, dependency.version];
      })
    );
    seen.set(path, {
      name: path.split('node_modules/').at(-1),
      version: pkg.version,
      dependencies,
    });
  }
  return [...seen.values()].sort((a, b) =>
    `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`)
  );
}
export function candidateInstallViolations(
  lock,
  kind,
  localNames = ['@threadplane/core', '@threadplane/langgraph']
) {
  const errors = [];
  for (const name of localNames)
    if (!lock.packages?.[`node_modules/${name}`])
      errors.push(`Missing installed local package ${name}`);
  for (const [path, pkg] of Object.entries(lock.packages ?? {})) {
    if (!path.includes('node_modules/')) continue;
    const name = path.split('node_modules/').at(-1);
    if (
      name.startsWith('@threadplane/') &&
      (!localNames.includes(name) ||
        pkg.link ||
        !/^file:.*\.tgz$/.test(pkg.resolved ?? ''))
    )
      errors.push(`${name} must resolve to its local tarball`);
    if (
      kind === 'node' &&
      (/^@angular\//.test(name) ||
        [
          'react',
          'react-dom',
          'rxjs',
          '@types/react',
          '@types/react-dom',
          '@threadplane/content',
          '@cacheplane/partial-markdown',
        ].includes(name))
    )
      errors.push(`Node candidate installed framework ${name}`);
    if (kind === 'react' && name.startsWith('@angular/'))
      errors.push(`React candidate installed Angular ${name}`);
    if (
      kind === 'angular' &&
      ['react', 'react-dom', '@types/react', '@types/react-dom'].includes(name)
    )
      errors.push(`Angular candidate installed React ${name}`);
    if (
      /^@ag-ui\//.test(name) ||
      ['openai', '@anthropic-ai/sdk'].includes(name)
    )
      errors.push(`Unrelated candidate backend ${name}`);
  }
  return errors;
}
/** Map each locked `name@version` to the ranges its mandatory edges declare. */
export function lockedEdgeRanges(lock) {
  return Object.fromEntries(
    Object.entries(lock.packages ?? {})
      .filter(([path]) => path.includes('node_modules/'))
      .map(([path, pkg]) => [
        `${path.split('node_modules/').at(-1)}@${pkg.version}`,
        {
          ...pkg.dependencies,
          ...Object.fromEntries(
            Object.entries(pkg.peerDependencies ?? {}).filter(
              ([name]) => !pkg.peerDependenciesMeta?.[name]?.optional
            )
          ),
        },
      ])
  );
}
export function vendorOverrides(
  vendors,
  seeds = ['@langchain/langgraph-sdk', '@langchain/core'],
  { edgeRanges = {}, rootPins = [] } = {}
) {
  const graph = new Map(vendors.map((v) => [`${v.name}@${v.version}`, v]));
  function pin(name, version, ancestors = []) {
    const key = `${name}@${version}`,
      vendor = graph.get(key);
    assert.ok(vendor, `Missing override vendor ${key}`);
    assert.ok(!ancestors.includes(key), `Cyclic vendor override ${key}`);
    // A vendor pinned at the consumer root is pinned once. npm 11 drops the
    // root pin's nested selectors when another owner (the SDK's peer edge to
    // @langchain/core) re-pins the same node inside its own subtree.
    const dependencies = Object.entries(vendor.dependencies).filter(
      ([dependency, dependencyVersion]) =>
        !rootPins.includes(`${dependency}@${dependencyVersion}`)
    );
    if (!dependencies.length) return version;
    return {
      '.': version,
      ...Object.fromEntries(
        dependencies.map(
          ([dependency, dependencyVersion]) => {
            // npm 10 can reuse a same-name descendant across incompatible
            // owner subtrees unless the override selector is qualified. npm 11
            // applies a qualified selector only when the resolver's candidate
            // satisfies it, so the owner's declared range qualifies instead of
            // the locked version: a hoisted zod 4 still matches
            // `zod@^3.25.76 || ^4` and is replaced by the pinned 3.25.76.
            const range = edgeRanges[key]?.[dependency];
            const selector =
              range && validRange(range) && satisfies(dependencyVersion, range)
                ? range
                : dependencyVersion;
            return [
              `${dependency}@${selector}`,
              pin(dependency, dependencyVersion, [...ancestors, key]),
            ];
          }
        )
      ),
    };
  }
  return Object.fromEntries(
    seeds.map((name) => {
      // A qualified root selects one reviewed version when a consumer needs
      // incompatible versions of the same vendor in separate subtrees.
      const vendor = graph.get(name) ?? vendors.find((v) => v.name === name);
      assert.ok(vendor, `Missing root vendor ${name}`);
      return [`${vendor.name}@${vendor.version}`, pin(vendor.name, vendor.version)];
    })
  );
}
// npm resolves an optional peer that two installed packages declare, even when
// nothing installs it. Before a release is published its version is not on the
// registry, so the install fails with ERESOLVE. Point such a peer at its local
// tarball: npm reads the manifest there and still leaves the peer uninstalled.
export function optionalPeerOverrides(records, available = {}) {
  return Object.fromEntries(
    Object.values(records).flatMap(({ manifest }) =>
      Object.keys(manifest.peerDependencies ?? {})
        .filter(
          (name) =>
            name.startsWith('@threadplane/') &&
            manifest.peerDependenciesMeta?.[name]?.optional &&
            !records[name] &&
            available[name]
        )
        .map((name) => [name, available[name]])
    )
  );
}
export function installCandidateConsumer(
  consumer,
  manifest,
  tarballs,
  rootLock,
  kind,
  available = {}
) {
  const records = localArtifactRecords(tarballs);
  const localManifests = Object.fromEntries(
    Object.entries(records).map(([name, record]) => [name, record.manifest])
  );
  const localVendors = lockedVendorGraph(
    rootLock,
    Object.keys(tarballs),
    {},
    localManifests
  );
  const externalRoots = [
    ...new Set(
      localVendors
        .filter(({ name }) => name.startsWith('@threadplane/'))
        .flatMap(({ dependencies }) =>
          Object.keys(dependencies).filter(
            (name) => !name.startsWith('@threadplane/')
          )
        )
    ),
  ];
  const vendors = lockedVendorGraph(rootLock);
  const rootPins = [
    ...Object.keys(vendorOverrides(vendors)),
    ...Object.keys(vendorOverrides(localVendors, externalRoots)),
  ];
  const options = { edgeRanges: lockedEdgeRanges(rootLock), rootPins };
  const overrides = {
    ...vendorOverrides(vendors, undefined, options),
    ...vendorOverrides(localVendors, externalRoots, options),
  };
  // The SDK and its LangChain peer are peers of the package: the consumer
  // names both at the locked versions, as an application would install them.
  const direct = {
    ...manifest.dependencies,
    '@langchain/core':
      rootLock.packages['node_modules/@langchain/core'].version,
    '@langchain/langgraph-sdk':
      rootLock.packages['node_modules/@langchain/langgraph-sdk'].version,
    ...tarballs,
  };
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify(
      {
        ...manifest,
        dependencies: direct,
        overrides: {
          ...overrides,
          ...optionalPeerOverrides(records, available),
          ...Object.fromEntries(
            Object.keys(tarballs).map((name) => [name, `$${name}`])
          ),
        },
      },
      null,
      2
    )
  );
  console.log(
    runConsumer(
      'npm',
      ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
      consumer
    )
  );
  const lock = JSON.parse(
    readFileSync(join(consumer, 'package-lock.json'), 'utf8')
  );
  assert.deepEqual(
    candidateInstallViolations(lock, kind, Object.keys(tarballs)),
    []
  );
  assertLocalResolutions(consumer, lock, tarballs);
  const artifacts = assertInstalledArtifacts(
    consumer,
    Object.fromEntries(
      Object.entries(records).map(([name, record]) => [name, record.files])
    )
  );
  assert.deepEqual(
    lockedVendorGraph(lock, Object.keys(tarballs)),
    localVendors,
    'Installed local package dependency edges preserve the exact locked graph'
  );
  assert.deepEqual(
    lockedVendorGraph(lock),
    vendors,
    'Installed backend dependency edges preserve the reviewed locked graph'
  );
  for (const vendor of vendors) {
    assert.ok(
      Object.entries(lock.packages).some(
        ([path, pkg]) =>
          path.split('node_modules/').at(-1) === vendor.name &&
          pkg.version === vendor.version
      ),
      `Installed locked vendor ${vendor.name}@${vendor.version}`
    );
  }
  return {
    vendors,
    localVendors,
    artifacts,
    footprint: installFootprint(consumer, lock),
    versions: Object.fromEntries(
      Object.entries(lock.packages)
        .filter(([path]) => path.includes('node_modules/'))
        .map(([path, pkg]) => [path, pkg.version])
    ),
  };
}
export function assertCandidateComposition(runtimeInputs, typeInputs) {
  const runtime = runtimeInputs.map((path) => path.replaceAll('\\', '/'));
  const types = typeInputs.map((path) => path.replaceAll('\\', '/'));
  for (const path of [...runtime, ...types]) {
    assert.ok(
      !path.split('/').includes('..'),
      `Unexpected composition path ${path}`
    );
    assert.ok(
      !path.includes('/libs/langgraph/') && !path.startsWith('libs/langgraph/'),
      'No workspace backend source'
    );
    assert.ok(
      !/(?:^|\/)runtime-entry\.d\.ts$/.test(path),
      'No surrogate backend declarations'
    );
    assert.ok(
      !/(?:^|\/)runtime-entry\.js$/.test(path),
      'No private bundled fixture backend'
    );
  }
  assert.ok(
    runtime.some((path) =>
      path.endsWith(
        'node_modules/@threadplane/langgraph/src/runtime/create-session.js'
      )
    ),
    'Actual installed candidate runtime required'
  );
  assert.ok(
    types.some((path) =>
      path.endsWith(
        'node_modules/@threadplane/langgraph/src/runtime/create-session.d.ts'
      )
    ),
    'Actual installed candidate declarations required'
  );
}
export function assertBackendGraph(inputs) {
  for (const path of inputs) {
    assert.ok(
      !/(?:^|\/)node_modules\/(?:@angular\/|react(?:-dom)?\/|rxjs\/|@threadplane\/(?:angular|react|chat|telemetry)\/)/.test(
        path
      ) && !/(?:^|\/)libs\/langgraph\//.test(path),
      `Forbidden backend graph ${path}`
    );
  }
}
