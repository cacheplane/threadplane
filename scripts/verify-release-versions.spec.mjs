import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import {
  distTagForVersion,
  verifyReleaseVersions,
} from './verify-release-versions.mjs';

async function writeJson(path, value) {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function createWorkspace(projectVersions) {
  const workspaceRoot = await mkdtemp(join(tmpdir(), 'tplane-release-versions-'));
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
      packages: ['@threadplane/chat', '@threadplane/langgraph', '@threadplane/render'],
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
