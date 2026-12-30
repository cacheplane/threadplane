import { expect, test } from './fixtures/website-test';

for (const width of [320, 1280]) {
  test(`adapter choice updates the install, factory and both starting points at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            document.documentElement.dataset['copy'] = text;
          },
        },
      });
    });
    await page.goto('/docs/choosing-an-adapter');
    const shell = page.locator('[data-workspace-shell]');
    await expect(shell).toHaveAttribute('data-hydrated', 'true');
    const article = shell.getByRole('article', {
      name: 'Choosing an adapter',
      exact: true,
    });
    const api = article.getByRole('radio', { name: /AG-UI/ });
    await expect(api).toBeChecked();
    for (const adapter of ['ag-ui', 'langgraph']) {
      if (adapter === 'langgraph') {
        await api.press('ArrowRight');
        await expect(
          article.getByRole('radio', { name: /LangGraph/ })
        ).toBeChecked();
      }
      const setup = article.locator('.ad-setup .ad-snippets:visible');
      await expect(setup).toHaveCount(1);
      const commands = setup.getByRole('button', { name: /Copy code|Copied/ });
      await commands.first().click();
      const copied = page.locator('html');
      await expect(copied).toHaveAttribute(
        'data-copy',
        new RegExp(`npm install --save-exact @threadplane/${adapter}@`)
      );
      await commands.last().click();
      await expect(copied).toHaveAttribute(
        'data-copy',
        /export async function createSession/
      );
      const code = await copied.getAttribute('data-copy');
      expect(code).toContain(`import('@threadplane/${adapter}')`);
      expect(code).toContain(
        adapter === 'ag-ui'
          ? "url: 'http://127.0.0.1:8000/agent'"
          : "assistantId: 'trip'"
      );
      const callout = article.locator('.ad-start:visible');
      await expect(callout).toHaveCount(1);
      await expect(callout).toContainText(
        adapter === 'ag-ui' ? 'AG-UI quickstarts' : 'LangGraph quickstarts'
      );
      const pickerBottom = await article
        .locator('.ad-picker')
        .evaluate((element) => element.getBoundingClientRect().bottom);
      const calloutTop = await callout.evaluate(
        (element) => element.getBoundingClientRect().top
      );
      expect(calloutTop).toBeGreaterThan(pickerBottom);
      for (const framework of ['angular', 'react']) {
        await expect(
          callout.getByRole('link', { name: new RegExp(framework, 'i') })
        ).toHaveAttribute(
          'href',
          `/docs/${framework}/${adapter}/getting-started/quickstart`
        );
      }
    }
    const comparison = article.getByRole('table', {
      name: 'AG-UI vs. LangGraph',
    });
    await expect(comparison.locator('.ad-feature svg')).toHaveCount(9);
    const reconnect = comparison
      .getByRole('row')
      .filter({ hasText: 'Rejoin a live run' });
    await expect(reconnect.locator('[data-label="AG-UI"]')).toHaveText(
      'Unsupported'
    );
    await expect(reconnect.locator('[data-label="LangGraph"]')).toContainText(
      'joinStream(runId)'
    );
    const providers = article.getByRole('table', { name: 'AG-UI providers' });
    await expect(providers.locator('tbody tr')).toHaveCount(4);
    await expect(providers.locator('td[data-status="partial"]')).toContainText(
      'Per tool'
    );
    for (const [name, path, transport] of [
      ['LangGraph bridge', 'ag-ui/guides/interrupts', 'auto / protocol'],
      ['AWS Strands', 'runtimes/aws-strands/overview', 'protocol'],
      [
        'Microsoft Agent Framework',
        'runtimes/microsoft-agent-framework/overview',
        'protocol',
      ],
      ['Mastra', 'runtimes/mastra/overview', 'protocol'],
    ]) {
      const row = providers.getByRole('row').filter({ hasText: name });
      await expect(row.locator('td[data-label="Interrupts"] code')).toHaveText(
        transport.split(' / ')
      );
      await expect(row.locator('img')).toBeVisible();
      for (const framework of ['Angular', 'React']) {
        await expect(
          row.getByRole('link', { name: `Run ${name} in ${framework}` })
        ).toHaveAttribute(
          'href',
          `/docs/${framework.toLowerCase()}/${path}?mode=run`
        );
      }
    }
    for (const preview of await article.locator('.qs-recording').all()) {
      await preview.getByRole('button', { name: 'Play message' }).click();
      await expect(preview.locator('img')).toHaveAttribute(
        'src',
        /-model\.gif$/
      );
    }
    await expect(article.locator('.qs-recording')).toHaveCount(2);
    expect(await article.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(
      0
    );
  });
}
