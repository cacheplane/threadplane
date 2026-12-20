import { resolve } from 'node:path';
import { startAimock } from '../../libs/e2e-harness/src/aimock-runner';

// Reuse the corresponding Angular suite's model responses. The real Python
// server, browser transport and UI all run through the public serve target.
void startAimock({
  mode: 'replay',
  port: Number(process.env.MOCK_PORT),
  fixturePath: resolve(
    __dirname,
    '..',
    process.env.REACT_EXAMPLE!,
    'angular/e2e/fixtures'
  ),
});
