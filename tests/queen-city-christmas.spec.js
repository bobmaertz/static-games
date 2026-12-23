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
// Go through a door, talk to whoever runs the place, and come back out. Market stalls have no indoors.
async function visit(page, find) {
  await use(page, find);
  if (!(await page.evaluate(() => !!gameDebug.room))) return;
  await use(page, (t) => t.npc && t.npc.keep);
  await page.evaluate(() => gameDebug.outside());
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
      used['s' + i] = used['n' + i] = 1;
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
    await visit(page, (t) => t.door && t.door.a1[0] === 'item');
    await use(page, (t) => t.npc && t.npc.tr);
    await visit(page, (t) => t.door && t.door.a1[0] === 'buy');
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
    for (const id of ids) await visit(page, `(t) => t.door && t.door.a1[2] === '${id}'`);
    await page.evaluate(() => { const D = gameDebug; D.S.party = []; D.me.x = D.snack.x; D.me.y = D.snack.y; });
    await page.waitForTimeout(150);
    expect(await page.evaluate((i) => gameDebug.S.st['n' + i], lv), 'only a beagle finds snacks').toBeFalsy();
    await page.evaluate(() => { gameDebug.S.party = ['b1']; });
    await expect.poll(() => page.evaluate((i) => gameDebug.S.st['n' + i], lv)).toBe(1);
    await settle(page);
    await page.evaluate(() => { const D = gameDebug; D.me.x = D.sauce.x; D.me.y = D.sauce.y; });
    await expect.poll(() => page.evaluate((i) => gameDebug.S.st['s' + i], lv)).toBe(1);
    await settle(page);
  }
  await page.evaluate(() => { gameDebug.S.lv = 5; gameDebug.load(5); });
  await visit(page, (t) => t.door && t.door.a1[0] === 'reserve');
  expect(await page.evaluate(() => Object.keys(gameDebug.QUEST).filter((q) => !gameDebug.perk(q)))).toEqual([]);
});

test('fits a phone, and carries the copyright line', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await boot(page);
  await expect(page.locator('#cr')).toContainText('2026 Bob Maertz');
  await page.screenshot({ path: 'test-results/title-phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('every building has an inside, and nobody can get stuck in it', async ({ page }) => {
  await start(page);
  const problems = await page.evaluate(() => {
    const D = gameDebug, out = [];
    D.LV.forEach((V, i) => {
      D.S.lv = i; D.load(i);
      for (const b of D.L.b.filter((x) => x.k !== 'stall')) {
        D.enter(b);
        const R = D.L, name = `${V.n}, ${R.n}`, seen = new Set(['5,8']), q = [[5, 8]];
        while (q.length) {
          const [x, y] = q.pop();
          for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const X = x + a, Y = y + c;
            if (X < 0 || Y < 0 || X >= R.w || Y >= R.h || R.sol[Y * R.w + X] || seen.has(X + ',' + Y)) continue;
            seen.add(X + ',' + Y); q.push([X, Y]);
          }
        }
        if (!seen.has('5,9')) out.push(`${name}: no way out`);
        if (!D.npc.every((n) => n.L)) out.push(`${name}: somebody has no sprite`);
        for (const n of D.npc) {
          const x = Math.floor(n.x / 16), y = Math.floor(n.y / 16);
          // Next to them, or across a counter.
          if (![[x, y + 1], [x, y + 2], [x - 1, y], [x + 1, y]].some((p) => seen.has(p + ''))) out.push(`${name}: cannot reach a person`);
          if (R.sol[y * R.w + x]) out.push(`${name}: person inside furniture`);
        }
        D.outside();
        if (D.L.n !== V.n) out.push(`${name}: did not come back outside`);
      }
    });
    return out;
  });
  expect(problems).toEqual([]);
});

test('walking up to a door goes in, and walking down over the mat comes out', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { const D = gameDebug, t = D.targets().find((x) => x.door && x.door.t === 'GIFTS'); D.me.x = t.x; D.me.y = t.y + 8; });
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => page.evaluate(() => !!gameDebug.room)).toBe(true);
  await page.waitForTimeout(700); // keep walking up to the counter
  await page.keyboard.up('ArrowUp');
  expect(await page.evaluate(() => gameDebug.near && !!gameDebug.near.npc.keep), 'can talk across the counter').toBe(true);
  // The shop still charges: being indoors must not look like a town with no coins left.
  await page.evaluate(() => { gameDebug.S.coins = 1; });
  await page.keyboard.press('z');
  await settle(page);
  expect(await page.evaluate(() => gameDebug.S.g[0][0])).toBe(0);
  await page.keyboard.down('ArrowDown');
  await expect.poll(() => page.evaluate(() => !!gameDebug.room)).toBe(false);
  await page.keyboard.up('ArrowDown');
  expect(await page.evaluate(() => gameDebug.L.n)).toBe('CVG Airport');
});

test('everyone facing left is an exact mirror of facing right', async ({ page }) => {
  await boot(page);
  const wrong = await page.evaluate(() => {
    const D = gameDebug, out = [];
    const px = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return (x, y) => [0, 1, 2, 3].map((k) => d[(y * c.width + x) * 4 + k]) + ''; };
    for (const c of D.CAST0) for (const f of [0, 1]) {
      const isDog = 'dp'.includes(c.k), r = isDog ? D.dog(c, 0, f, 0) : D.human(c, 3, f), l = isDog ? D.dog(c, 1, f, 0) : D.human(c, 2, f), R = px(r), L = px(l);
      let bad = 0;
      for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (R(x, y) !== L(r.width - 1 - x, y)) bad++;
      if (bad) out.push(`${c.n}: ${bad} pixels`);
    }
    return out;
  });
  expect(wrong).toEqual([]);
});

test('two thumbs or a double tap never zoom the page', async ({ page }) => {
  await start(page);
  await page.click('#listB');
  const r = await page.evaluate(() => ({
    // iPhone Safari zooms through these events, whatever the viewport tag says.
    open: ['gesturestart', 'gesturechange', 'dblclick'].filter((t) => document.querySelector('#bA').dispatchEvent(new Event(t, { bubbles: true, cancelable: true }))),
    zoomable: [...document.querySelectorAll('body, body *:not(script):not(style)')].filter((e) => !['none', 'pan-y'].includes(getComputedStyle(e).touchAction)).map((e) => e.id || e.tagName),
    meta: document.querySelector('meta[name=viewport]').content,
  }));
  expect(r.open).toEqual([]);
  expect(r.zoomable).toEqual([]);
  expect(r.meta).toContain('user-scalable=no');

  // A tap that misses the buttons is swallowed; taps on menus still work normally.
  const swallowed = await page.evaluate(() => ['#pad', '#stage', '#bA', '#cl', '#listB'].map((q) => !document.querySelector(q).dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }))));
  expect(swallowed).toEqual([true, true, true, false, false]);
});
