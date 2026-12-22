// Shared test setup: every test fails if the page logs a script error.
const base = require('@playwright/test');

const test = base.test.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await use(page);
    base.expect(errors, 'the page should not log errors').toEqual([]);
  },
});

module.exports = { test, expect: base.expect };
