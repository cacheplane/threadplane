import assert from 'node:assert/strict';
import test from 'node:test';
import { createProjectGraphAsync } from '@nx/devkit';
import { ESLint } from 'eslint';

// A Node test process exits only once its event loop is empty. On a developer
// machine createProjectGraphAsync() asks the Nx daemon for the graph and the
// daemon connection stays open afterwards, so this spec passes and then never
// exits. CI never sees that because CI=true already disables the daemon: build
// the graph in-process here too. Nx reads this lazily, on the first graph call.
process.env.NX_DAEMON = 'false';

test('actual Nx rule admits content A2UI types and rejects unrelated layers and framework/backend imports', async () => {
  const graph = await createProjectGraphAsync();
  assert.ok(graph.nodes.content.data.tags.includes('layer:content'));
  assert.ok(graph.nodes.a2ui.data.tags.includes('layer:a2ui'));
  const eslint = new ESLint();
  async function violations(target) {
    const [result] = await eslint.lintText(`import type { A2uiMessage } from '${target}';\nexport type Probe = A2uiMessage;\n`, {
      filePath: 'libs/content/src/a2ui/nx-policy-probe.ts',
    });
    assert.equal(result.fatalErrorCount, 0);
    return result.messages.filter((message) => message.ruleId === '@nx/enforce-module-boundaries');
  }
  assert.deepEqual(await violations('@threadplane/a2ui'), []);
  for (const target of ['@threadplane/angular', '@threadplane/react', '@threadplane/angular/render', '@threadplane/langgraph', '@threadplane/ag-ui', 'react', 'react-dom', 'rxjs', '@angular/core', '@langchain/langgraph-sdk', '@ag-ui/client']) {
    assert.ok((await violations(target)).length > 0, `${target} must remain rejected`);
  }
});
