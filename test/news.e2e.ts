import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openNews } from './news-page.ts';

test('a standalone feed creates a filtered pile, assigns a new action and undoes it', async t => {
  const page = await openNews(t, { reducedMotion: 'reduce' });
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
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
