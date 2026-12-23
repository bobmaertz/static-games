const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./fixtures');

const root = path.join(__dirname, '..');
const games = fs.readdirSync(root).filter((d) => d !== 'dist' && d !== 'node_modules' && fs.existsSync(path.join(root, d, 'index.html')));

test('the front page links every game, and every cover loads', async ({ page }) => {
  await page.goto('/');
  const links = await page.locator('a.game').evaluateAll((a) => a.map((x) => x.getAttribute('href').replace(/\/$/, '')));
  expect(links.sort()).toEqual(games.sort());
  expect(await page.locator('img').evaluateAll((i) => i.every((x) => x.complete && x.naturalWidth > 0))).toBe(true);
  await expect(page.locator('footer')).toContainText('2026 Bob Maertz');
});

for (const game of games) {
  test(`${game} loads nothing from other sites`, async ({ page }) => {
    const outside = [];
    page.on('request', (r) => { if (!/^(data|blob):|^http:\/\/127\.0\.0\.1:4173\//.test(r.url())) outside.push(r.url()); });
    // Same policy the live site sends.
    const csp = fs.readFileSync(path.join(root, '_headers'), 'utf8').match(/Content-Security-Policy: (.+)/)[1];
    await page.route('**/*', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } });
    });
    await page.goto(`/${game}/`);
    await page.waitForTimeout(800);
    expect(outside).toEqual([]);
  });

  test(`${game} carries its copyright line and the full license of its font`, async ({ request }) => {
    const html = await (await request.get(`/${game}/`)).text();
    expect(html).toContain('2026 Bob Maertz');
    if (html.includes('@font-face')) {
      expect(html).toContain('Copyright 2021 The Pixelify Sans Project Authors');
      expect(html).toContain('SIL OPEN FONT LICENSE Version 1.1');
      expect(html).toContain('OTHER DEALINGS IN THE FONT SOFTWARE');
    }
  });
}
