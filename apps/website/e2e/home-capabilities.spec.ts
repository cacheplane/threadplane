import { test, expect, type Locator } from './fixtures/website-test';

for (const width of [1440, 1024, 768, 375]) {
  test(`capability cards keep a consistent grid at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const section = page.getByRole('region', {
      name: 'Agent work, carried through.',
    });
    await expect(section.getByRole('heading', { level: 3 })).toHaveText([
      'Persistent.',
      'Durable.',
      'Visible.',
      'Reviewable.',
      'Resumable.',
    ]);
    const cards = section.locator('article');
    const layout = await cards.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        const required = (selector: string) => {
          const child = element.querySelector(selector);
          if (!child) throw new Error('Missing ' + selector);
          return child;
        };
        const copy = required('.capability-copy').getBoundingClientRect();
        const illustration = required(
          '.capability-illustration'
        ).getBoundingClientRect();
        const controls = required(
          '.capability-controls'
        ).getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          x: rect.x,
          right: rect.right,
          y: rect.y,
          bottom: rect.bottom,
          height: rect.height,
          copyX: copy.x,
          copyBottom: copy.bottom,
          imageX: illustration.x,
          imageY: illustration.y,
          imageRight: illustration.right,
          imageBottom: illustration.bottom,
          imageWidth: illustration.width,
          imageHeight: illustration.height,
          controlsTop: controls.top,
          controlsBottom: controls.bottom,
          controlsRight: controls.right,
          padding: style.padding,
          headingSize: getComputedStyle(required('h3')).fontSize,
        };
      })
    );
    for (const [index, card] of layout.entries()) {
      expect(card.x).toBeCloseTo(layout[0].x, 0);
      expect(card.right).toBeCloseTo(layout[0].right, 0);
      expect(card.padding).toBe(layout[0].padding);
      expect(card.headingSize).toBe(layout[0].headingSize);
      expect(card.imageWidth).toBeCloseTo(layout[0].imageWidth, 0);
      expect(card.imageWidth / card.imageHeight).toBeCloseTo(1.5, 2);
      expect(card.imageRight).toBeLessThan(card.right);
      expect(card.imageBottom).toBeLessThan(card.bottom);
      expect(card.controlsRight).toBeCloseTo(card.imageRight, 0);
      expect(card.controlsTop - card.imageBottom).toBeGreaterThanOrEqual(10);
      expect(card.bottom - card.controlsBottom).toBeGreaterThanOrEqual(23);
      if (index > 0)
        expect(card.y - layout[index - 1].bottom).toBeCloseTo(16, 0);
      if (width >= 768) {
        expect(card.height).toBeCloseTo(layout[0].height, 0);
        if (index % 2 === 0) expect(card.copyX).toBeLessThan(card.imageX);
        else expect(card.imageX).toBeLessThan(card.copyX);
      } else {
        expect(card.copyBottom).toBeLessThan(card.imageY);
      }
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth
      )
    ).toBeLessThanOrEqual(1);
  });
}

test('capabilities link to their relevant guides and expose descriptive illustrations', async ({
  page,
}) => {
  await page.goto('/');
  const section = page.getByRole('region', {
    name: 'Agent work, carried through.',
  });
  const destinations = [
    '/durable-threads',
    '/docs/angular/langgraph/guides/durable-execution',
    '/docs/angular/chat/components/chat-tool-calls',
    '/human-in-the-loop',
    '/docs/angular/langgraph/guides/persistence#checkpoint-recovery',
  ];
  for (const [index, href] of destinations.entries()) {
    const card = section.locator('article').nth(index);
    await expect(card.getByRole('link')).toHaveAttribute('href', href);
    await expect(card.getByRole('img')).toHaveAttribute('aria-label', /\S+/);
  }
  await section.getByRole('link', { name: 'Explore human approval' }).focus();
  await expect(
    section.getByRole('link', { name: 'Explore human approval' })
  ).toBeFocused();
});

async function center(card: Locator) {
  await card.evaluate((el) =>
    el.scrollIntoView({ behavior: 'instant', block: 'center' })
  );
}

test('capability animations play both themes on screen and pause off screen', async ({
  page,
}) => {
  await page.goto('/');
  const section = page.locator('#capabilities');
  const first = section.locator('video').first();
  await expect(section.locator('video').last()).not.toHaveAttribute(
    'src',
    /.+/
  );
  for (const theme of ['Light', 'Dark']) {
    await section.getByRole('button', { name: theme, exact: true }).click();
    for (const name of [
      'persistent',
      'durable',
      'visible',
      'reviewable',
      'resumable',
    ]) {
      const card = section.locator('#capability-' + name);
      await center(card);
      const video = card.locator('video');
      await expect(video).toHaveAttribute(
        'src',
        `/media/capabilities/${name}-${theme.toLowerCase()}.mp4`
      );
      await expect
        .poll(() =>
          video.evaluate(
            (el) =>
              el instanceof HTMLVideoElement && !el.paused && el.currentTime > 0
          )
        )
        .toBe(true);
      await expect(video).toHaveCSS('opacity', '1');
      await expect(video).toHaveJSProperty('muted', true);
      await expect(video).toHaveJSProperty('loop', true);
      await expect(video).toHaveJSProperty('playsInline', true);
    }
    await expect(first).toHaveJSProperty('paused', true);
  }
});

test('capability animations respect reduced motion and explicit playback choices', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const card = page.locator('#capability-reviewable');
  const video = card.locator('video');
  await center(card);
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 1080);
  await expect(video).not.toHaveAttribute('src', /.+/);
  await card.getByRole('button', { name: /^Play / }).click();
  await card.getByRole('button', { name: /^Pause / }).click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page
    .locator('#capabilities')
    .getByRole('button', { name: 'Dark', exact: true })
    .click();
  await center(card);
  await expect(card.locator('img')).toHaveAttribute(
    'src',
    /reviewable-dark\.png$/
  );
  await expect(video).toHaveJSProperty('paused', true);
  await card.getByRole('button', { name: /^Replay / }).click();
  await expect(card.getByRole('button', { name: /^Pause / })).toBeVisible();
  await expect(video).toHaveJSProperty('paused', false);
});

test('capability animations keep the illustration if the clip fails', async ({
  page,
}) => {
  await page.route('**/media/capabilities/persistent-light.mp4', (route) =>
    route.abort()
  );
  await page.goto('/');
  const card = page.locator('#capability-persistent');
  await center(card);
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 1080);
  await expect(card.locator('video')).toHaveAttribute(
    'src',
    /persistent-light\.mp4$/
  );
  await expect(card.getByRole('button')).toHaveCount(0);
  await expect(card.locator('video')).toHaveCSS('opacity', '0');
  await expect(card.getByRole('img')).toBeVisible();
});
