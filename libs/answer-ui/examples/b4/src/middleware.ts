import { allow, defineMiddleware, reject } from '@b4run/sdk';
import { compileMessage } from '@threadplane/answer-ui/compiler';
import { compilerDiagnostic } from './diagnostic';

/**
 * Optional. Compiles the whole answer before any of it is sent, so the reader
 * waits for all of it, and one bad block rejects the text around it too. The
 * browser compiles every block again and refuses only the bad one.
 */
function checkAnswer({
  routeId,
  finalMessage,
}: {
  routeId: string;
  finalMessage: string;
}) {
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
    // reader is told only that it could not be shown. `b4 dev` 0.15.5 does
    // not print stderr, so this is not a warning.
    console.info(compilerDiagnostic(error, finalMessage));
    return reject(422, {
      error: 'That answer could not be shown. Please try again.',
    });
  }
}

// Local example only. A deployment must authenticate and authorize thread access.
export default defineMiddleware({
  handle() {
    return allow();
  },
  // Answers stream unless you ask for the check: defining `after` is what
  // makes B4.run hold them back.
  ...(process.env['CHECK_ANSWERS'] === '1' ? { after: checkAnswer } : {}),
});
