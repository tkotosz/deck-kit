import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { openNews } from './news-page.ts';

const title = (page: Page) => page.locator('.swipe-card h2');
const showsCard = (page: Page, text: string) => title(page).getByText(text, { exact: true }).waitFor();

async function center(page: Page) {
  const box = await page.locator('.swipe-card').boundingBox();
  assert.ok(box);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Waits until the card is on its way out. */
const isLeaving = (page: Page) =>
  page.waitForFunction(() => {
    const card = document.querySelector('.swipe-card');
    return card !== null && Number(getComputedStyle(card).opacity) < 1;
  });

/** Real touches, with as many fingers as there are points. */
async function touchScreen(page: Page) {
  const session = await page.context().newCDPSession(page);
  return async (type: 'touchStart' | 'touchMove' | 'touchEnd', ...fingers: { x: number; y: number }[]) => {
    await session.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map((finger, id) => ({ ...finger, id })) });
    // Motion moves the card once per frame.
    await page.waitForTimeout(40);
  };
}

test('a card touched while it leaves still reports its action', async t => {
  const page = await openNews(t);
  await showsCard(page, 'The theater reopens');
  const { x, y } = await center(page);
  await page.keyboard.press('ArrowRight');
  await page.mouse.move(x, y);
  await isLeaving(page);
  await page.mouse.down();
  await page.mouse.up();
  await page.getByText('Bookmarked', { exact: true }).waitFor();
  await showsCard(page, 'A new telescope sees first light');
  // The deck goes on.
  await page.keyboard.press('ArrowLeft');
  await page.getByText('All sorted').waitFor();
});

test('a card whose animation is stopped still reports its action', async t => {
  const page = await openNews(t);
  await showsCard(page, 'The theater reopens');
  await page.keyboard.press('ArrowRight');
  await isLeaving(page);
  // Sent to the card itself, so it arrives although the card takes no pointers: Motion stops the animation.
  await page
    .locator('.swipe-card')
    .dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 });
  await page.getByText('Bookmarked', { exact: true }).waitFor();
  await showsCard(page, 'A new telescope sees first light');
});

test('a second finger cancels the drag, and one finger swipes again', async t => {
  const page = await openNews(t, { hasTouch: true });
  await showsCard(page, 'The theater reopens');
  const { x, y } = await center(page);
  const touch = await touchScreen(page);

  // Spread: the second finger comes before the drag, in the middle of it, or beside the card.
  for (const [before, second] of [
    [0, { x: x - 40, y }],
    [120, { x: x - 40, y }],
    [120, { x, y: 20 }],
  ] as const) {
    await touch('touchStart', { x, y });
    if (before) {
      await touch('touchMove', { x: x + before / 2, y });
      await touch('touchMove', { x: x + before, y });
      await page.locator('.swipe-intent').waitFor();
    }
    await touch('touchStart', { x: x + before, y }, second);
    await touch('touchMove', { x: x + 90, y }, second);
    await touch('touchMove', { x: x + 150, y }, second);
    assert.equal(await page.locator('.swipe-intent').count(), 0);
    await touch('touchEnd');
    await page.waitForTimeout(400);
    await showsCard(page, 'The theater reopens');
    const now = await center(page);
    assert.ok(Math.hypot(now.x - x, now.y - y) < 1, 'the card is back in its place');
  }

  await touch('touchStart', { x, y });
  await touch('touchMove', { x: x + 90, y });
  await touch('touchMove', { x: x + 150, y });
  await touch('touchEnd');
  await page.getByText('Bookmarked', { exact: true }).waitFor();
  await showsCard(page, 'A new telescope sees first light');
});
