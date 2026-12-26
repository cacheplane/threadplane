/**
 * The Threadplane projects npm installs together with a package. Before a
 * release only a local tarball has their version, so a proof packs them too.
 * `scripts/react-parity` has the same rule; importing it from here would make
 * a project cycle.
 */
export function publishedDependencies(manifest) {
  return Object.keys(manifest.dependencies ?? {})
    .filter((name) => name.startsWith('@threadplane/'))
    .map((name) => name.slice('@threadplane/'.length));
}
