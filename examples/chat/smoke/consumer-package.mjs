export function applyAngularLane(packageJson, selectedLane) {
  return {
    ...packageJson,
    dependencies: {
      ...packageJson.dependencies,
      ...selectedLane.dependencies,
    },
    devDependencies: {
      ...packageJson.devDependencies,
      ...selectedLane.devDependencies,
    },
  };
}

// Update only pins from the previous scaffold. Keep user-selected versions.
export function refreshConsumerDependencies(pkg, template) {
  for (const [section, name, oldVersion] of [
    ['dependencies', 'katex', '^0.17.0'],
    ['dependencies', 'zod', '4.3.6'],
    ['devDependencies', 'ws', '8.21.3'],
  ]) {
    if (pkg[section]?.[name] === oldVersion) {
      pkg[section][name] = template[section][name];
    }
  }
  pkg.overrides = { ...template.overrides, ...pkg.overrides };
}

export function strictNpmEnv(base = process.env) {
  return {
    ...base,
    npm_config_legacy_peer_deps: 'false',
    NPM_CONFIG_LEGACY_PEER_DEPS: 'false',
  };
}
