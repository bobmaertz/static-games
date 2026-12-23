const { test, expect } = require('./fixtures');

// The game exposes `gameDebug` (its state and town data) for these tests.
const boot = async (page, hash = '') => {
  await page.goto('/second-pressing/' + hash);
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

test('on every level, every door, room and lost single can be reached', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('z');
  expect(await page.evaluate(() => {
    const D = gameDebug, out = [];
    const flood = (first, open) => {
      const q = [first], seen = new Set([String(first)]);
      while (q.length) {
        const [a, b] = q.pop();
        for (const [c, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = [a + c, b + d];
          if (open(...k) && !seen.has(String(k))) { seen.add(String(k)); q.push(k); }
        }
      }
      return seen;
    };
    for (let seed = 1; seed <= 25; seed++) for (let lv = 0; lv < 6; lv++) {
      D.go(lv, seed * 7919);
      const at = `level ${lv + 1} seed ${seed}: `, town = flood([Math.floor(D.me.x / 16), Math.floor(D.me.y / 16)], (i, j) => D.map[j]?.[i] !== undefined && ![3, 4, 5].includes(D.map[j][i]));
      if (D.blocked(D.me.x, D.me.y)) out.push(at + 'starts stuck');
      if (D.houses.filter((h) => h.shop === lv).length !== 1) out.push(at + 'shop count');
      if (D.houses.filter((h) => h.party >= 0).length !== D.LV[lv].party) out.push(at + 'party count');
      let singles = 0;
      for (const h of D.houses) {
        if (!town.has([h.x + 1, h.y + 3] + '')) out.push(at + 'door blocked');
        const r = D.makeRoom(h), free = (i, j) => i >= 0 && j >= 0 && i < 10 && j < 7 && !r.o.some((e) => i >= e.i && i < e.i + e.w && j >= e.j && j < e.j + e.d);
        if (!free(4, 6) || !free(5, 6)) out.push(at + 'way out blocked');
        const inside = flood([4, 6], free);
        for (const e of r.o) {
          if (e.single !== undefined) singles++;
          let ok = false;
          for (let i = e.i - 1; i <= e.i + e.w; i++) for (let j = e.j - 1; j <= e.j + e.d; j++) if (inside.has([i, j] + '') && (i >= e.i && i < e.i + e.w || j >= e.j && j < e.j + e.d)) ok = true;
          if (!ok) out.push(at + 'cannot reach ' + e.k);
        }
      }
      if (singles !== 3) out.push(at + 'singles ' + singles);
    }
    return out;
  })).toEqual([]);
});

test('walks into a house, finds a lost single, and walks out again', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('z');
  await page.keyboard.press('z');
  await page.evaluate(() => { const D = gameDebug, h = D.houses.find((q) => q.single >= 0); D.me.x = h.x * 16 + 24; D.me.y = h.y * 16 + 62; });
  await page.waitForTimeout(100);
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => page.evaluate(() => !!gameDebug.room)).toBe(true);
  await page.keyboard.up('ArrowUp');
  await page.evaluate(() => {
    const D = gameDebug, e = D.room.o.find((o) => o.single !== undefined), set = (i, j, d) => { D.me.x = 16 + i * 16 + 8; D.me.y = 48 + j * 16 + (d === 1 ? 6 : 12); D.me.d = d; };
    D.room.folk.length = 0; // nobody in the way of the search
    if (e.k === 'bed') set(e.i ? e.i - 1 : 1, e.j, e.i ? 3 : 2); else set(e.i, e.j + 1, 1);
  });
  await page.keyboard.press('z');
  await expect(page.locator('#msg')).toContainText('You found a lost single');
  await page.keyboard.press('z');
  await page.evaluate(() => { gameDebug.me.x = 96; gameDebug.me.y = 150; });
  await page.keyboard.down('ArrowDown');
  await expect.poll(() => page.evaluate(() => !!gameDebug.room)).toBe(false);
  await page.keyboard.up('ArrowDown');
  expect(await page.evaluate(() => [gameDebug.S.cur.s.length, gameDebug.S.cur.doors.length])).toEqual([1, 1]);
});

test('walks with the keyboard and the pad', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('z');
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

test('a direction pressed right after closing a message is not ignored', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('z');
  // Both presses land before the next frame is drawn.
  const from = await page.evaluate(() => {
    const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    key('keydown', 'KeyZ'); key('keyup', 'KeyZ'); key('keydown', 'ArrowRight');
    return gameDebug.me.x;
  });
  await expect.poll(() => page.evaluate(() => gameDebug.me.x)).toBeGreaterThan(from + 25);
});

test('all six records can be found, the brother had each one first, and progress is saved', async ({ page }) => {
  test.setTimeout(90_000);
  await boot(page, '#Sam+Alex');
  await expect(page.locator('#msg')).toContainText('Sam, the town');
  await page.keyboard.press('z');
  for (let n = 0; n < 6; n++) {
    await expect(page.locator('#card')).toContainText(`Level ${n + 1}:`);
    await page.keyboard.press('z');
    // Skip the walk to the shop and across its floor.
    await page.evaluate(() => { const D = gameDebug, h = D.houses.find((q) => q.shop >= 0); D.me.x = h.x * 16 + 24; D.me.y = h.y * 16 + 62; });
    await page.waitForTimeout(100);
    await page.keyboard.down('ArrowUp');
    await expect.poll(() => page.evaluate(() => !!gameDebug.room)).toBe(true);
    await page.keyboard.up('ArrowUp');
    await page.evaluate(() => { gameDebug.me.x = 96; gameDebug.me.y = 104; gameDebug.me.d = 1; });
    await page.keyboard.press('z');
    expect(await mode(page)).toBe('crate');
    do await page.keyboard.press('ArrowRight');
    while (!(await page.evaluate(() => gameDebug.crate.recs[gameDebug.crate.i].yes)));
    await page.keyboard.press('z');
    await expect(page.locator('#msg')).toContainText('Sam found');
    await page.keyboard.press('z');
    await expect(page.locator('#msg')).toContainText('Alex, your better brother in every way, found it first.');
    await page.keyboard.press('z');
    await expect(page.locator('#card')).toContainText(`Level ${n + 1} cleared`);
    await expect(page.locator('#card')).toContainText('1st place: Alex. 2nd place: Sam.');
    if (n === 2) { // leaving on a summary still counts the level
      await page.reload();
      await page.waitForFunction(() => window.gameDebug && gameDebug.mode === 'title');
    }
    await page.keyboard.press('z');
  }
  expect(await mode(page)).toBe('end');
  await page.keyboard.press('z');
  await expect(page.locator('#card')).toContainText('Level by level');
  await expect(page.locator('#card')).toContainText('Alex: 18/18');
  await boot(page);
  await expect(page.locator('#msg')).toContainText('Welcome back. 6 of 6');
});

test('with no names in the link, the rival stays anonymous', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#msg')).toContainText('The town has gone silent');
  await page.keyboard.press('z');
  await page.keyboard.press('z');
  await page.keyboard.press('x');
  await expect(page.locator('#msg')).toContainText("Your rival's is not.");
});

test('a name in the link is shown only as plain text', async ({ page }) => {
  await boot(page, '#' + encodeURIComponent('<b>Al</b>1'));
  await expect(page.locator('#msg')).toContainText('bAlb, the town');
  expect(await page.locator('#msg *').count()).toBe(0);
});

test('two thumbs, a double tap or a missed tap never zoom the page', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => ({
    open: ['gesturestart', 'gesturechange', 'dblclick'].filter((t) => document.querySelector('#a').dispatchEvent(new Event(t, { bubbles: true, cancelable: true }))),
    zoomable: [...document.querySelectorAll('body, body *:not(script):not(style)')].filter((e) => !['none', 'pan-y'].includes(getComputedStyle(e).touchAction)).map((e) => e.id || e.tagName),
    meta: document.querySelector('meta[name=viewport]').content,
    swallowed: ['#ctl', '#scr', '#pad', '#a', '#mute', '#card'].map((q) => !document.querySelector(q).dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }))),
  }));
  expect(r.open).toEqual([]);
  expect(r.zoomable).toEqual([]);
  expect(r.meta).toContain('user-scalable=no');
  expect(r.swallowed).toEqual([true, true, true, true, false, false]);
});

test('real touches work: tap the screen, the card, the buttons and the pad', async ({ browser }) => {
  const page = await (await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 720 } })).newPage();
  await boot(page);
  await page.tap('#scr');
  expect(await mode(page)).toBe('intro');
  await page.tap('#card');
  expect(await mode(page)).toBe('walk');
  await page.tap('#b');
  expect(await mode(page)).toBe('bag');
  await page.tap('#a');
  expect(await mode(page)).toBe('walk');
  await page.tap('#mute');
  await expect(page.locator('#mute')).toHaveText('Unmute');
  await page.context().close();
});

test('one tap starts real sound, even with an iPhone on silent, and Mute stops it', async ({ browser }) => {
  const page = await (await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 720 } })).newPage();
  await page.addInitScript(() => {
    // Stand in for iOS's audio session, and listen in on whatever reaches the speakers.
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        const ear = this.context.createAnalyser(), data = new Float32Array(ear.fftSize);
        connect.call(this, ear);
        window.loud = () => { ear.getFloatTimeDomainData(data); return Math.max(...data.map(Math.abs)); };
      }
      return connect.call(this, to, ...rest);
    };
  });
  await boot(page);
  await page.tap('#a');
  expect(await page.evaluate(() => navigator.audioSession.type)).toBe('playback');
  await page.tap('#a');
  // Stand outside the first record shop, where its music leaks through the door.
  await page.evaluate(() => { const D = gameDebug, h = D.houses.find((q) => q.shop >= 0); D.me.x = h.x * 16 + 24; D.me.y = h.y * 16 + 62; });
  await expect.poll(() => page.evaluate(() => loud())).toBeGreaterThan(0.02);
  await page.tap('#mute');
  await expect.poll(() => page.evaluate(() => loud())).toBe(0);
  expect(await page.evaluate(() => navigator.audioSession.type)).toBe('auto');
  await page.tap('#mute');
  await expect.poll(() => page.evaluate(() => loud())).toBeGreaterThan(0.02);
  await page.context().close();
});

test('the page carries the copyright line and the full font license', async ({ request }) => {
  const html = await (await request.get('/second-pressing/')).text();
  expect(html).toContain('Copyright (c) 2026 Bob Maertz');
  expect(html).toContain('Copyright 2021 The Pixelify Sans Project Authors');
  expect(html).toContain('SIL OPEN FONT LICENSE Version 1.1');
  expect(html).toContain('OTHER DEALINGS IN THE FONT SOFTWARE');
});
