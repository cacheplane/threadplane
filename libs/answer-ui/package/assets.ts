import { emptyModule } from '../src/empty-module';
import { reportRuntime } from '../src/runtime-report';
import { workerStarter } from '../src/start-worker';
import { arrives, Unavailable } from '../src/unavailable';

export { engineBytes } from './engine';

/** Trusted Types take a worker's address only from a policy with a name. */
interface ScriptPolicy {
  createScriptURL(address: string): string;
}
interface ScriptPolicies {
  createPolicy(name: string, rules: ScriptPolicy): ScriptPolicy;
}
let policy: ScriptPolicy | undefined;
function trusted(address: string): string {
  const { trustedTypes } = globalThis as { trustedTypes?: ScriptPolicies };
  try {
    policy ??= trustedTypes?.createPolicy('threadplane-answer-ui', {
      createScriptURL: (own) => own,
    });
  } catch {
    // The page does not list the name. Its default policy may still do.
  }
  return policy?.createScriptURL(address) ?? address;
}

const script = (text: string) =>
  URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));

/**
 * Whether this page runs a worker made from text. An empty one asks, so that
 * a page which refuses does not download the worker for nothing.
 */
const allowsText = () =>
  new Promise<void>((allowed, refused) => {
    // It would obey the policy of the page, and a file can have its own.
    new WebAssembly.Instance(new WebAssembly.Module(emptyModule));
    const address = script('postMessage(0)');
    const worker = new Worker(trusted(address));
    const end = () => {
      worker.terminate();
      URL.revokeObjectURL(address);
    };
    worker.onmessage = () => {
      end();
      allowed();
    };
    worker.onerror = () => {
      end();
      refused(Error('This page does not allow "worker-src blob:"'));
    };
  });

let asked: Promise<void> | undefined;
let made: Promise<string> | undefined;
/** The worker as text. Every bundler carries it. */
const textAddress = () =>
  (made ??= (async () => {
    await (asked ??= allowsText());
    const { text } = await arrives(import('./chunks/worker-text.js'));
    // Kept for the life of the page: blocks start workers again and again.
    return script(text);
  })().catch((error) => {
    made = undefined;
    throw error;
  }));

/** The worker's own chunk, where the bundler keeps it apart (Vite, esbuild, Angular). */
async function chunkAddress() {
  // webpack writes the path of the source file here. Download nothing for it.
  if (!/^http/.test(import.meta.url))
    throw Error('This build has no worker in a chunk of its own');
  const { url } = await arrives(import('./chunks/worker-self.js'));
  if (!/^http/.test(url) || url === import.meta.url)
    throw Error('This build has no worker in a chunk of its own');
  return url;
}

/** Load the worker ahead of the first block that needs it. */
export const prepareWorker = () =>
  void textAddress()
    .catch(chunkAddress)
    .catch(() => undefined);

export const spawnWorker = workerStarter(
  [
    async () => new Worker(trusted(await textAddress())),
    async () => new Worker(trusted(await chunkAddress()), { type: 'module' }),
    // The file that webpack, Rspack and Next emit for exactly this expression.
    () => new Worker(new URL('./worker.js', import.meta.url)),
  ],
  (reasons) =>
    reportRuntime(
      'the worker (worker.js)',
      ...reasons.map((reason) =>
        reason instanceof Unavailable ? reason.cause : reason
      )
    )
);
