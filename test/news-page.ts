import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { TestContext } from 'node:test';
import { build } from 'esbuild';
import { type BrowserContextOptions, chromium } from 'playwright-core';

/** Opens the news example in Chrome at phone size, past the swipe guide. */
export async function openNews(t: TestContext, options: BrowserContextOptions = {}) {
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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, ...options });
  page.setDefaultTimeout(5000);
  await page.goto(`http://127.0.0.1:${address.port}`);
  await page.getByRole('button', { name: 'Got it', exact: true }).click();
  return page;
}
