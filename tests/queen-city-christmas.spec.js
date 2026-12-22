const { test, expect } = require('./fixtures');

// The game exposes `gameDebug` (its state and place data) for these tests.
const boot = async (page) => {
  await page.goto('/queen-city-christmas/');
  await page.waitForFunction(() => window.gameDebug && gameDebug.mode === 'title');
};
const start = async (page, hero = 0) => {
  await boot(page);
  await page.click('#start');
  await page.locator('#cg button').nth(hero).click();
  await page.click('#gg');
  await settle(page);
};
// Read through dialogs (taking the first choice) until the player can walk or a panel opens.
async function settle(page) {
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(100);
    if (!(await page.evaluate(() => gameDebug.busy))) return;
    if (await page.locator('#dlg .o button').first().isVisible()) await page.locator('#dlg .o button').first().click();
    else if (await page.locator('#dlg').isVisible()) await page.keyboard.press('z');
    else if (await page.locator('#pan').isVisible()) return;
  }
  throw new Error('stuck: ' + (await page.innerText('#stage')).slice(0, 120));
}
// Stand next to the first thing that matches and press A. (Skips the walk between things.)
async function use(page, find) {
  const ok = await page.evaluate((src) => {
    const D = gameDebug, t = D.targets().find(eval(src));
    if (!t) return false;
    D.me.x = t.x; D.me.y = t.y; D.me.d = 1;
    D.hist().forEach((h) => { h.x = t.x; h.y = t.y; });
    D.look();
    return true;
  }, find.toString());
  expect(ok, 'nothing matches ' + find).toBe(true);
  await page.keyboard.press('z');
  await settle(page);
}
async function ride(page, to) {
  await use(page, (t) => t.exit);
  await page.click(`[data-l="${to}"]:not([disabled])`);
  await settle(page);
  expect(await page.evaluate(() => gameDebug.S.lv)).toBe(to);
}

test('every place is reachable and the city data is consistent', async ({ page }) => {
  await boot(page);
  await page.click('#start');
  await page.click('#gg');
  const problems = await page.evaluate(() => {
    const D = gameDebug, out = [], used = { sy: 1 };
    D.LV.forEach((V, i) => {
      D.load(i);
      const open = new Set(D.reach().map(String)), seen = {};
      for (const t of D.targets()) {
        const k = [Math.floor(t.x / 16), Math.floor((t.y - 1) / 16)] + '';
        const name = t.pile ? 'pile ' + k : t.npc ? 'person ' + k : t.door ? 'door ' + (t.door.t || k) : t.table ? 'table' : 'exit';
        seen[name] = seen[name] || open.has(k);
      }
      for (const n in seen) if (!seen[n]) out.push(`${V.n}: cannot reach ${n}`);
      if (!open.has(V.sc[0] + ',' + V.sc[1])) out.push(`${V.n}: hot sauce blocked`);
      used['s' + i] = 1;
      V.b.forEach((b) => {
        if (b.t && b.t.length * 4 + 5 > b.r[2] * 16) out.push(`${V.n}: sign too wide, ${b.t}`);
        for (const c of b.t || '') if (c !== ' ' && !D.FT[c]) out.push(`no letter for ${c}`);
        if (b.a1[0] === 'st') { used[b.a1[2]] = 1; if (!D.QUEST[b.a1[1]].i[b.a1[2]]) out.push(`unknown stamp ${b.a1[2]}`); }
      });
    });
    for (const q in D.QUEST) for (const k in D.QUEST[q].i) if (!used[k]) out.push(`stamp nowhere: ${k}`);
    const placed = D.LV.flatMap((l) => l.m.map((m) => m[0]));
    D.CAST0.forEach((c) => { if (placed.filter((p) => p === c.id).length !== 1) out.push(`cast: ${c.id}`); });
    return out;
  });
  expect(problems).toEqual([]);
});

test('walks, throws snowballs, and lets Santa lead', async ({ page }) => {
  await start(page, 5);
  expect(await page.evaluate(() => gameDebug.S.lead)).toBe('santa');
  const x = () => page.evaluate(() => gameDebug.me.x);
  const a = await x();
  await page.keyboard.down('ArrowRight');
  await expect.poll(x).toBeGreaterThan(a + 25);
  await page.keyboard.up('ArrowRight');
  const b = await x(), pad = await page.locator('#dp').boundingBox();
  if (pad) { // hidden on desktops, which use the keyboard
    await page.mouse.move(pad.x + 12, pad.y + pad.height / 2);
    await page.mouse.down();
    await expect.poll(x).toBeLessThan(b - 15);
    await page.mouse.up();
  }
  await page.evaluate(() => { const D = gameDebug; Object.assign(D.me, { x: 100, y: 204, d: 3 }); Object.assign(D.bugs[0], { x: 135, y: 204, t: 999, vx: 0, vy: 0 }); });
  await page.keyboard.press('x');
  await expect.poll(() => page.evaluate(() => gameDebug.S.merry)).toBe(1);
});

test('the whole story plays from the airport to the last hand of cards', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  await use(page, (t) => t.exit);
  await expect(page.locator('.line'), 'the bus waits for the shopping list').toHaveCount(0);
  for (let lv = 0; lv < 6; lv++) {
    await page.evaluate(() => { gameDebug.S.coins = 60; });
    while (await page.evaluate(() => gameDebug.npc.some((n) => n.id))) await use(page, (t) => t.npc && t.npc.id);
    await use(page, (t) => t.door && t.door.a1[0] === 'item');
    await use(page, (t) => t.npc && t.npc.tr);
    await use(page, (t) => t.door && t.door.a1[0] === 'buy');
    await use(page, (t) => t.pile && t.pile.g);
    expect(await page.evaluate(() => gameDebug.S.g[gameDebug.S.lv])).toEqual([1, 1, 1]);
    if (lv === 3) { await ride(page, 6); await ride(page, 7); await ride(page, 3); }
    if (lv < 5) await ride(page, lv + 1);
  }
  expect(await page.evaluate(() => gameDebug.S.party.length)).toBe(10);

  await page.reload();
  await page.click('#cont');
  expect(await page.evaluate(() => [gameDebug.S.lv, gameDebug.S.party.length]), 'progress is saved').toEqual([5, 10]);

  await use(page, (t) => t.table);
  for (let i = 0; i < 90 && !(await page.locator('#rg').count()); i++) {
    await page.click('#dk');
    await page.evaluate(() => { const c = [...document.querySelectorAll('[data-i]')]; (c.find((x) => !x.classList.contains('hot')) || c[0]).click(); });
  }
  await page.locator((await page.locator('#rs').count()) ? '#rs' : '#rg').click();
  await page.locator('#dlg .o button').first().click();
  let story = '';
  for (let i = 0; i < 20 && !(await page.locator('#ag').count()); i++) {
    await page.waitForTimeout(250);
    if (await page.locator('#dlg').isVisible()) { story += await page.innerText('#dlg .t'); await page.keyboard.press('z'); }
  }
  expect(story).toContain('smallest reindeer');
  expect(story).not.toContain('undefined');
  await expect(page.locator('#ag')).toBeVisible();
});

test('every stamp can be earned', async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  for (let lv = 0; lv < 8; lv++) {
    await page.evaluate((i) => { gameDebug.S.lv = i; gameDebug.S.max = 5; gameDebug.load(i); }, lv);
    const ids = await page.evaluate(() => gameDebug.L.b.filter((b) => b.a1[0] === 'st').map((b) => b.a1[2]));
    for (const id of ids) await use(page, `(t) => t.door && t.door.a1[2] === '${id}'`);
    await page.evaluate(() => { const D = gameDebug; D.me.x = D.sauce.x; D.me.y = D.sauce.y; });
    await expect.poll(() => page.evaluate((i) => gameDebug.S.st['s' + i], lv)).toBe(1);
    await settle(page);
  }
  await page.evaluate(() => { gameDebug.S.lv = 5; gameDebug.load(5); });
  await use(page, (t) => t.door && t.door.a1[0] === 'reserve');
  expect(await page.evaluate(() => Object.keys(gameDebug.QUEST).filter((q) => !gameDebug.perk(q)))).toEqual([]);
});

test('fits a phone, and carries the copyright line', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await boot(page);
  await expect(page.locator('#cr')).toContainText('2026 Bob Maertz');
  await page.screenshot({ path: 'test-results/title-phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
