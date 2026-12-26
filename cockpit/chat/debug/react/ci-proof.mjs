import { execFileSync } from 'node:child_process';

// Keep ordinary local E2E runs independent of the locked CI toolchain.
if (process.env.COCKPIT_DEBUG_PROOF === 'true') {
  execFileSync(process.execPath, [
    '--test',
    '--test-concurrency=1',
    'scripts/react-cockpit/chat-debug-configuration.spec.mjs',
  ], { stdio: 'inherit' });
  execFileSync(process.execPath, [
    'scripts/react-cockpit/chat-debug-native-session-probe.mjs',
  ], { stdio: 'inherit' });
}
