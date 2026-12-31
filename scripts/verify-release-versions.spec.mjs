import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  distTagForVersion,
  verifyReleaseVersions,
} from './verify-release-versions.mjs';

async function writeJson(path, value) {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function createWorkspace(projectVersions) {
  const workspaceRoot = await mkdtemp(
    join(tmpdir(), 'tplane-release-versions-')
  );
  onTestFinished(() => rm(workspaceRoot, { recursive: true, force: true }));
  const projects = Object.keys(projectVersions);

  await writeJson(join(workspaceRoot, 'nx.json'), {
    release: {
      groups: {
        publishable: {
          projects,
          projectsRelationship: 'fixed',
        },
      },
    },
  });

  for (const [projectName, version] of Object.entries(projectVersions)) {
    const projectRoot = join(workspaceRoot, 'libs', projectName);
    await mkdir(projectRoot, { recursive: true });
    await writeJson(join(projectRoot, 'project.json'), {
      name: projectName,
      targets: {
        'nx-release-publish': {
          options: {
            packageRoot: 'dist/{projectRoot}',
          },
        },
      },
    });
    await writeJson(join(projectRoot, 'package.json'), {
      name: `@threadplane/${projectName}`,
      version,
    });
    await writeFile(
      join(projectRoot, 'README.md'),
      `npm install --save-exact @threadplane/${projectName}@${version}\n`
    );
  }

  return workspaceRoot;
}

describe('verifyReleaseVersions', () => {
  it('accepts a fixed release group where every package shares the same version', async () => {
    const workspaceRoot = await createWorkspace({
      chat: '0.0.13',
      langgraph: '0.0.13',
      render: '0.0.13',
    });

    await expect(
      verifyReleaseVersions({ workspaceRoot, expectedTag: 'v0.0.13' })
    ).resolves.toEqual({
      version: '0.0.13',
      packages: [
        '@threadplane/chat',
        '@threadplane/langgraph',
        '@threadplane/render',
      ],
    });
  });

  it('rejects release groups with mixed package versions', async () => {
    const workspaceRoot = await createWorkspace({
      chat: '0.0.13',
      langgraph: '0.0.12',
      render: '0.0.13',
    });

    await expect(
      verifyReleaseVersions({ workspaceRoot, expectedTag: 'v0.0.13' })
    ).rejects.toThrow(
      'Release group "publishable" must publish atomically with one uniform version.'
    );
  });

  it('rejects a release tag that does not match the uniform package version', async () => {
    const workspaceRoot = await createWorkspace({
      chat: '0.0.13',
      langgraph: '0.0.13',
      render: '0.0.13',
    });

    await expect(
      verifyReleaseVersions({ workspaceRoot, expectedTag: 'v0.0.12' })
    ).rejects.toThrow(
      'Release tag v0.0.12 does not match package version 0.0.13.'
    );
  });

  it('rejects public packages that are missing from the release group', async () => {
    const workspaceRoot = await createWorkspace({
      chat: '0.0.13',
      langgraph: '0.0.13',
    });
    const projectRoot = join(workspaceRoot, 'libs', 'render');
    await mkdir(projectRoot, { recursive: true });
    await writeJson(join(projectRoot, 'project.json'), {
      name: 'render',
      targets: {
        'nx-release-publish': {
          options: {
            packageRoot: 'dist/libs/render',
          },
        },
      },
    });
    await writeJson(join(projectRoot, 'package.json'), {
      name: '@threadplane/render',
      version: '0.0.13',
    });

    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      'Public package @threadplane/render is not included in release group "publishable".'
    );
  });

  it('rejects release projects without an explicit dist publish root', async () => {
    const workspaceRoot = await createWorkspace({
      chat: '0.0.13',
      telemetry: '0.0.13',
    });
    await writeJson(join(workspaceRoot, 'libs', 'telemetry', 'project.json'), {
      name: 'telemetry',
      targets: {
        'nx-release-publish': {
          options: {},
        },
      },
    });

    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      'Release project "telemetry" must publish from dist/{projectRoot}.'
    );
  });
});

describe('release installation instructions', () => {
  const version = '0.4.0-rc.6';
  const old = '0.4.0-rc.5';

  it('detects the rc.6 regression and syncs package instructions without moving the live guide', async () => {
    const workspaceRoot = await createWorkspace({
      react: version,
      core: version,
    });
    const readme = join(workspaceRoot, 'libs/react/README.md');
    const guide = join(workspaceRoot, 'README.md');
    const previous = `npm install --save-exact @threadplane/react@${old} @threadplane/core@${old} react@19`;
    const history = `Previously released @threadplane/react@${old}`;
    await writeFile(guide, previous);
    await writeFile(readme, [previous, history].join('\n'));
    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      /react.*README.md.*rc\.5.*rc\.6/
    );
    await verifyReleaseVersions({ workspaceRoot, syncReadmes: true });
    expect(await readFile(readme, 'utf8')).toBe(
      [previous.replaceAll(old, version), history].join('\n')
    );
    expect(await readFile(guide, 'utf8')).toBe(previous);
    await verifyReleaseVersions({ workspaceRoot });
  });

  it.each(['', '@next', '@^0.4.0', '@0.4.0-rc.5'])(
    'rejects a companion with pin "%s"',
    async (pin) => {
      const workspaceRoot = await createWorkspace({
        react: version,
        core: version,
      });
      await writeFile(
        join(workspaceRoot, 'libs/react/README.md'),
        `npm install --save-exact @threadplane/react@${version} @threadplane/core${pin}`
      );
      await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
        /@threadplane\/core/
      );
    }
  );

  it('rejects a stale optional peer even when the package versions match', async () => {
    const workspaceRoot = await createWorkspace({
      react: version,
      a2ui: version,
    });
    await writeJson(join(workspaceRoot, 'libs/react/package.json'), {
      name: '@threadplane/react',
      version,
      peerDependencies: { '@threadplane/a2ui': old },
      peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } },
    });
    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      /peerDependencies.*@threadplane\/a2ui/
    );
  });

  it('accepts Answer UI as a dependency of React and Angular only at the exact release version', async () => {
    const workspaceRoot = await createWorkspace({
      react: version,
      angular: version,
      'answer-ui': version,
    });
    for (const project of ['react', 'angular']) {
      const path = join(workspaceRoot, 'libs', project, 'package.json');
      const manifest = { name: `@threadplane/${project}`, version };
      const write = (range) =>
        writeJson(path, {
          ...manifest,
          dependencies: { '@threadplane/answer-ui': range },
        });
      for (const range of [old, `^${version}`]) {
        await write(range);
        await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
          /dependencies.*@threadplane\/answer-ui/
        );
      }
      await write(version);
      await expect(
        verifyReleaseVersions({ workspaceRoot })
      ).resolves.toMatchObject({ version });
    }
  });

  it('leaves all READMEs alone when one package has no install command', async () => {
    const workspaceRoot = await createWorkspace({
      core: version,
      react: version,
    });
    const path = join(workspaceRoot, 'libs/core/README.md');
    const stale = `npm install --save-exact @threadplane/core@${old}`;
    await writeFile(path, stale);
    await writeFile(
      join(workspaceRoot, 'libs/react/README.md'),
      'See the docs.'
    );
    await expect(
      verifyReleaseVersions({ workspaceRoot, syncReadmes: true })
    ).rejects.toThrow(/install command/);
    expect(await readFile(path, 'utf8')).toBe(stale);
  });

  it('keeps a stable release distinct from the last candidate and supports multiline commands', async () => {
    const workspaceRoot = await createWorkspace({
      content: '0.4.0',
      core: '0.4.0',
    });
    const path = join(workspaceRoot, 'libs/content/README.md');
    const command = [
      'npm install --save-exact @threadplane/content@0.4.0 \\',
      '  @threadplane/core@0.4.0-rc.6',
    ].join('\n');
    await writeFile(path, command);
    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      /core@0\.4\.0-rc\.6/
    );
    await verifyReleaseVersions({ workspaceRoot, syncReadmes: true });
    expect(await readFile(path, 'utf8')).toBe(command.replace('-rc.6', ''));
  });

  it('syncs secondary entry point guides and verifies their actual packed contents', async () => {
    const workspaceRoot = await createWorkspace({
      angular: version,
      telemetry: version,
    });
    const root = join(workspaceRoot, 'libs/angular');
    const guide = join(root, 'chat/README.md');
    const manifest = {
      name: '@threadplane/angular',
      version,
      files: ['chat/package.json', 'chat/README.md'],
      peerDependencies: { '@threadplane/telemetry': '^' + version },
    };
    await writeJson(join(root, 'package.json'), manifest);
    await mkdir(join(root, 'chat'));
    const text = (v) =>
      `npm install --save-exact @threadplane/angular@${v}\n@threadplane/telemetry    ^${v}\n`;
    await writeFile(guide, text(old));
    await expect(verifyReleaseVersions({ workspaceRoot })).rejects.toThrow(
      /chat\/README.md/
    );
    await verifyReleaseVersions({ workspaceRoot, syncReadmes: true });
    expect(await readFile(guide, 'utf8')).toBe(text(version));
    await cp(join(workspaceRoot, 'libs'), join(workspaceRoot, 'dist/libs'), {
      recursive: true,
    });
    const packed = () => verifyReleaseVersions({ workspaceRoot, packed: true });
    await packed();
    const built = join(workspaceRoot, 'dist/libs/angular/chat/README.md');
    await writeFile(built, text(old));
    await expect(packed()).rejects.toThrow(/chat\/README.md/);
    await rm(built);
    await expect(packed()).rejects.toThrow(/chat\/README.md/);
  });

  it('checks copies of guides emitted by a builder', async () => {
    const workspaceRoot = await createWorkspace({ telemetry: version });
    const dist = join(workspaceRoot, 'dist/libs/telemetry');
    await cp(join(workspaceRoot, 'libs/telemetry'), dist, { recursive: true });
    await mkdir(join(dist, 'browser'));
    await writeFile(
      join(dist, 'browser/README.md'),
      `npm install @threadplane/telemetry@${old}`
    );
    await expect(
      verifyReleaseVersions({ workspaceRoot, packed: true })
    ).rejects.toThrow(/browser\/README.md/);
  });

  it('checks the README and manifest in the actual npm tarball after the build', async () => {
    const workspaceRoot = await createWorkspace({ react: version });
    const dist = join(workspaceRoot, 'dist/libs/react');
    await cp(join(workspaceRoot, 'libs/react'), dist, { recursive: true });
    const verify = () => verifyReleaseVersions({ workspaceRoot, packed: true });
    await verify();
    await writeFile(
      join(dist, 'README.md'),
      `npm install --save-exact @threadplane/react@${old}`
    );
    await expect(verify()).rejects.toThrow(/README.md/);
    await writeJson(join(dist, 'package.json'), {
      name: '@threadplane/react',
      version: old,
    });
    await expect(verify()).rejects.toThrow(/package.json/);
  });
});

describe('distTagForVersion', () => {
  it('publishes a full release under latest', () => {
    expect(distTagForVersion('0.4.0')).toBe('latest');
  });

  it('publishes a prerelease under next', () => {
    expect(distTagForVersion('0.4.0-rc.0')).toBe('next');
    expect(distTagForVersion('1.0.0-beta.2')).toBe('next');
  });

  it('rejects a version it cannot classify', () => {
    expect(() => distTagForVersion('v0.4.0')).toThrow(/dist-tag/);
    expect(() => distTagForVersion('')).toThrow(/dist-tag/);
  });

  it('accepts a prerelease tag that matches the package version', async () => {
    const workspaceRoot = await createWorkspace({
      angular: '0.4.0-rc.0',
      core: '0.4.0-rc.0',
    });

    await expect(
      verifyReleaseVersions({ workspaceRoot, expectedTag: 'v0.4.0-rc.0' })
    ).resolves.toMatchObject({ version: '0.4.0-rc.0' });
  });
});
