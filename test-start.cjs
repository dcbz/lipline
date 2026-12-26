// Run with playwright-core and a matching browser installed, against a local HTTP server.
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');

async function check(mode, spot) {
  const mobile = mode !== 'desktop';
  const browserType = mode === 'webkit' ? webkit : chromium;
  const browser = await browserType.launch({
    executablePath: process.env.TEST_BROWSER_PATH,
    args: browserType === chromium ? ['--enable-unsafe-swiftshader'] : [],
  });
  try {
    const page = await browser.newPage({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 960, height: 540 },
    });
    if (mode === 'small') {
      await page.setViewportSize({ width: 568, height: 320 });
      await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new Error('Storage disabled');
          },
        });
      });
    }
    const errors = new Set();
    page.on('pageerror', (e) => errors.add(e.stack || e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.add(m.location().url + ' ' + m.text());
    });
    try {
      await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8765/');
      for (const spotButton of await page.locator('[data-spot]').all()) {
        const box = await spotButton.boundingBox();
        assert.ok(
          box && box.y >= 0 && box.y + box.height <= page.viewportSize().height,
          'spot outside viewport',
        );
      }
      const button = page.locator('[data-spot="' + spot + '"]');
      if (mobile) await button.tap();
      else await button.click();
      await page.locator('#startOverlay').waitFor({ state: 'hidden', timeout: 3000 });
      await page.locator('#timer').waitFor({ state: 'visible', timeout: 45000 });
      await page.waitForFunction(
        () => state.z > 1 && document.querySelector('#timer').textContent !== '00:40',
        null,
        { timeout: 30000 },
      );
      assert.equal(await page.locator('#btnGo').isVisible(), mobile);
      assert.equal(
        await page.evaluate(() =>
          performance.getEntriesByType('resource').some((e) => /\.webp/.test(e.name)),
        ),
        false,
      );
      const switchView = () => (mobile ? page.locator('#btnCam').tap() : page.keyboard.press('c'));
      await switchView();
      await page.waitForFunction(() => state.wide);
      await switchView();
      await page.waitForFunction(() => !state.wide);
      if (!mobile) {
        await page.keyboard.down('w');
        await page.keyboard.down('ArrowRight');
        await page.waitForFunction(() => input.up && input.rt);
        await page.keyboard.up('w');
        await page.keyboard.up('ArrowRight');
        await page.waitForFunction(() => !input.up && !input.rt);
      } else {
        await page.setViewportSize(
          mode === 'small' ? { width: 320, height: 568 } : { width: 844, height: 390 },
        );
        for (const id of ['btnGo', 'btnLip', 'btnR']) {
          const box = await page.locator('#' + id).boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
          assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height);
        }
        await page.locator('#btnLip').tap();
        if (browserType === chromium) {
          const session = await page.context().newCDPSession(page);
          const send = (type, ...touchPoints) =>
            session.send('Input.dispatchTouchEvent', { type, touchPoints });
          const go = await page.locator('#btnGo').boundingBox();
          const right = { x: go.x + go.width / 2, y: go.y + go.height / 2, id: 2 };
          await send('touchStart', { x: 80, y: 230, id: 1 }, right);
          await send('touchMove', { x: 130, y: 190, id: 1 }, right);
          await page.waitForFunction(() => input.up && input.boost && tg.x > 0.5);
          await send('touchEnd');
          await page.waitForFunction(() => !input.up && !input.boost && !tg.active);
        }
      }
      if (process.env.TEST_AIR) {
        const lip = () => (mobile ? page.locator('#btnLip').tap() : page.keyboard.press('e'));
        await page.waitForFunction(() => state.ramp >= 0);
        await lip();
        await page.waitForFunction(() => state.height > 0.1);
        await lip();
        await page.waitForFunction(() => state.event.startsWith('INVERT'));
        await page.waitForFunction(() => state.wave > 0);
        console.log('Landed the invert and started a fresh wave');
      }
      console.log(
        mode,
        spot,
        await page.locator('#centerMsg').innerText(),
        await page.locator('#timer').innerText(),
      );
    } finally {
      assert.deepEqual([...errors], []);
    }
  } finally {
    await browser.close();
  }
}

check(process.argv[2] || 'desktop', process.argv[3] || 'right').catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
