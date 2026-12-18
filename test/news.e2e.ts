import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

test('a standalone feed creates a filtered pile, assigns a new action and undoes it', async t => {
  const bundle = await build({
    entryPoints: ['examples/news.tsx'],
    bundle: true,
    write: false,
    outdir: 'out',
  });
  const server = createServer((req, res) => {
    const file = bundle.outputFiles.find(file => file.path.endsWith(req.url!) && req.url !== '/');
    if (file) {
      res.setHeader('content-type', file.path.endsWith('.css') ? 'text/css' : 'text/javascript');
      res.end(file.contents);
    } else
      res.end('<!doctype html><link rel="stylesheet" href="/news.css"><div id="root"></div><script src="/news.js"></script>');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const executablePath = process.env.DECK_KIT_CHROME;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto(`http://127.0.0.1:${address.port}`);
  await button('Got it').click();
  await button('Settings').click();
  await button('New pile').click();
  await page.getByLabel('Name', { exact: true }).fill('Space');
  await page.getByLabel('Topic').selectOption('Science');
  await button(/^Left swipe/).click();
  await button('Add an action').click();
  await button(/^Bookmark Replaces/).click();
  await button('Remove Bookmark').waitFor();
  await button('Back').click();
  await button(/^Left swipe: Bookmark/).waitFor();
  await button('Back').click();
  await button('Close').click();
  await button('Space').click();
  const top = page.locator('.swipe-card h2');
  await top.getByText('A new telescope sees first light').waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.getByText('Bookmarked', { exact: true }).waitFor();
  await page.getByText('All sorted').waitFor();
  // A fresh load must respect the decision, then the inverse write.
  await button('Refresh').click();
  await page.getByText('All sorted').waitFor();
  await page.keyboard.press('Control+z');
  await top.waitFor();
  await button('Refresh').click();
  await top.waitFor();
  assert.equal(await top.textContent(), 'A new telescope sees first light');
  await button('Today').click();
  await top.getByText('The theater reopens').waitFor();
});
