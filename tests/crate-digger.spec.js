const { test, expect } = require('./fixtures');

// The game exposes `gameDebug` (its state and town data) for these tests.
const boot = async (page, hash = '') => {
  await page.goto('/crate-digger/' + hash);
  await page.waitForFunction(() => window.gameDebug && gameDebug.mode === 'title');
};
const mode = (page) => page.evaluate(() => gameDebug.mode);

test('tunes are complete and every decoy differs from the real one', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => gameDebug.TR.flatMap((t) => {
    const p = t.A.slice(0, 16), out = [];
    if (t.A.length !== 64 || t.B.length !== 64 || t.bass.length !== 16 || t.dr.length !== 16) out.push('length: ' + t.t);
    for (let s = 0; s < 50; s++) if (new Set([p, ...gameDebug.variants(p, gameDebug.rng(s))]).size !== 5) out.push('decoy: ' + t.t);
    return out;
  }))).toEqual([]);
});

test('every new town has six shops and every door can be walked to', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => {
    const D = gameDebug, out = [];
    for (let n = 0; n < 100; n++) {
      document.getElementById('new').click();
      const first = [Math.floor(D.me.x / 16), Math.floor(D.me.y / 16)], q = [first], seen = new Set([String(first)]);
      while (q.length) {
        const [a, b] = q.pop();
        for (const [c, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = [a + c, b + d], m = D.map[k[1]]?.[k[0]];
          if (m !== undefined && ![3, 4, 5].includes(m) && !seen.has(String(k))) { seen.add(String(k)); q.push(k); }
        }
      }
      if (D.houses.filter((h) => h.shop >= 0).length !== 6) out.push('shops ' + D.S.seed);
      if (D.houses.some((h) => !seen.has([h.x + 1, h.y + 3] + ''))) out.push('door ' + D.S.seed);
    }
    return out;
  })).toEqual([]);
});

test('walks with the keyboard and the pad', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('z');
  const x = () => page.evaluate(() => gameDebug.me.x);
  const a = await x();
  await page.keyboard.down('ArrowRight');
  await expect.poll(x).toBeGreaterThan(a + 25);
  await page.keyboard.up('ArrowRight');
  const b = await x(), pad = await page.locator('#pad').boundingBox();
  await page.mouse.move(pad.x + 12, pad.y + pad.height / 2);
  await page.mouse.down();
  await expect.poll(x).toBeLessThan(b - 15);
  await page.mouse.up();
});

test('all six records can be found, the brother had each one first, and progress is saved', async ({ page }) => {
  test.setTimeout(90_000);
  await boot(page, '#Sam+Alex');
  await expect(page.locator('#msg')).toContainText('Sam, the town');
  await page.keyboard.press('z');
  for (let n = 0; n < 6; n++) {
    // Skip the walk between shops.
    await page.evaluate((i) => { const D = gameDebug, h = D.houses.find((q) => q.shop === i); D.me.x = h.x * 16 + 24; D.me.y = h.y * 16 + 62; }, n);
    await page.waitForTimeout(100);
    await page.keyboard.down('ArrowUp');
    await expect.poll(() => mode(page)).toBe('crate');
    await page.keyboard.up('ArrowUp');
    do await page.keyboard.press('ArrowRight');
    while (!(await page.evaluate(() => gameDebug.crate.recs[gameDebug.crate.i].yes)));
    await page.keyboard.press('z');
    await expect(page.locator('#msg')).toContainText('Sam found');
    await page.keyboard.press('z');
    await expect(page.locator('#msg')).toContainText('Alex, your better brother in every way, found it first.');
    await page.keyboard.press('z');
  }
  expect(await mode(page)).toBe('end');
  await boot(page);
  await expect(page.locator('#msg')).toContainText('Welcome back. 6 of 6');
});

test('with no names in the link, the rival stays anonymous', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#msg')).toContainText('The town has gone silent');
  await page.keyboard.press('z');
  await page.keyboard.press('x');
  await expect(page.locator('#msg')).toContainText("Your rival's is not.");
});

test('a name in the link is shown only as plain text', async ({ page }) => {
  await boot(page, '#' + encodeURIComponent('<b>Al</b>1'));
  await expect(page.locator('#msg')).toContainText('bAlb, the town');
  expect(await page.locator('#msg *').count()).toBe(0);
});
