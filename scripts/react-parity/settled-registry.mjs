const SETTLED_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * Runs an install that resolves versions from the live npm registry, and tries
 * once more against the registry as it was six hours ago when it fails.
 *
 * For a few minutes after a third party publishes, npm can list a version
 * whose tarball still answers 404. A consumer install that picks that version
 * fails although nothing in this repository changed. Any other failure, such
 * as a peer conflict, repeats on the second attempt and still fails the job.
 *
 * `install` receives the extra environment for the attempt and may return a
 * promise.
 */
export function withSettledRegistryRetry(install, now = Date.now) {
  const retry = (error) => {
    const before = new Date(now() - SETTLED_AFTER_MS).toISOString();
    console.warn(
      `npm install failed (${error.message.split('\n')[0]}); retrying once with versions published before ${before}`
    );
    return install({ npm_config_before: before });
  };
  try {
    const result = install({});
    return typeof result?.then === 'function' ? result.catch(retry) : result;
  } catch (error) {
    return retry(error);
  }
}
