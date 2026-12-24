import { allow, defineMiddleware, reject } from '@b4run/sdk';
import { compileMessage } from '@threadplane/intelligent-ui/compiler';
import { compilerDiagnostic } from './diagnostic';

// Local example only. A deployment must authenticate and authorize thread access.
export default defineMiddleware({
  handle() {
    return allow();
  },
  // AG-UI buffers the final message for this hook. Omit after for live tokens.
  after({ routeId, finalMessage }) {
    if (routeId !== '/answers') return;
    try {
      const blocks = compileMessage(finalMessage);
      console.info(
        'Compiled interactive blocks',
        blocks.map((b) => b.length)
      );
    } catch (error) {
      // Why the answer was refused, for whoever runs the server: the
      // compiler's message and the size of the answer, never its text. The
      // client is told only that the answer did not compile.
      console.warn(compilerDiagnostic(error, finalMessage));
      return reject(422, { error: 'Unable to compile this answer' });
    }
  },
});
