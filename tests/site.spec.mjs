import { test, expect } from '@playwright/test';

const pages = [
  { path: '/index.html', title: /^JLiu$/, heading: /^JLiu$/ },
  { path: '/ceramics.html', title: /Ceramics — JLiu/, heading: /^Ceramics$/ },
  { path: '/photography.html', title: /Photography — JLiu/, heading: /^Photography$/ },
  { path: '/graphic-design.html', title: /Graphic Design — JLiu/, heading: /^Graphic Design$/ },
  { path: '/about.html', title: /About — JLiu/, heading: /Journey through Art/ },
  { path: '/contact.html', title: /Contact — JLiu/, heading: /^Contact$/ },
];

async function openChecked(page, path) {
  const problems = [];
  page.on('console', message => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
  page.on('requestfailed', request => {
    if (request.url().startsWith('http://127.0.0.1:4173')) {
      problems.push(`request failed: ${request.url()} ${request.failure()?.errorText || ''}`);
    }
  });
  page.on('response', response => {
    if (response.url().startsWith('http://127.0.0.1:4173') && response.status() >= 400) {
      problems.push(`HTTP ${response.status()}: ${response.url()}`);
    }
  });

  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response?.ok(), `${path} should load`).toBeTruthy();
  await page.waitForLoadState('load');
  return problems;
}

async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(500, Math.floor(innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      scrollTo(0, y);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(resolve => setTimeout(resolve, 250));
    scrollTo(0, 0);
  });
}

for (const sitePage of pages) {
  test(`${sitePage.path} renders without errors or overflow`, async ({ page }, testInfo) => {
    const problems = await openChecked(page, sitePage.path);
    await expect(page).toHaveTitle(sitePage.title);
    await expect(page.locator('h1, h2').filter({ hasText: sitePage.heading }).first()).toBeVisible();

    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; }));
    await scrollThrough(page);
    await expect.poll(() => page.evaluate(() => [...document.images]
      .filter(img => !img.closest('#lightbox'))
      .filter(img => {
        const style = getComputedStyle(img);
        const rect = img.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      })
      .filter(img => !img.complete || img.naturalWidth === 0).length), { timeout: 15_000 }).toBe(0);

    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      brokenImages: [...document.images]
        .filter(img => img.id !== 'lightbox-img' && !img.closest('#lightbox'))
        .filter(img => {
          const style = getComputedStyle(img);
          const rect = img.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
        })
        .filter(img => !img.complete || img.naturalWidth === 0)
        .map(img => img.alt || img.src.slice(0, 80)),
    }));
    expect(layout.scrollWidth, 'page should not overflow horizontally').toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(layout.brokenImages, 'all content images should decode').toEqual([]);
    expect(problems).toEqual([]);

    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    const screenshot = await page.screenshot({ animations: 'disabled' });
    await testInfo.attach(`${testInfo.project.name}-${sitePage.path.slice(1).replace('.html', '')}`, {
      body: screenshot,
      contentType: 'image/png',
    });
  });

  test(`${sitePage.path} Work menu stays inside the viewport`, async ({ page }) => {
    const problems = await openChecked(page, sitePage.path);
    const work = page.getByRole('button', { name: /Work/ });
    await work.click();
    const menu = page.locator('.dropdown .menu');
    await expect(menu).toBeVisible();
    for (const name of ['Ceramics', 'Photography', 'Graphic Design']) {
      await expect(menu.getByRole('link', { name })).toBeVisible();
    }
    const box = await menu.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(problems).toEqual([]);
  });
}

test('ceramics carousel and Light Form toggle work', async ({ page }) => {
  const problems = await openChecked(page, '/ceramics.html');
  const carousel = page.locator('.carousel');
  await carousel.scrollIntoViewIfNeeded();
  const before = await carousel.evaluate(el => el.scrollLeft);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => carousel.evaluate(el => el.scrollLeft)).toBeGreaterThan(before);

  const lamp = page.locator('.lf-photo');
  await lamp.scrollIntoViewIfNeeded();
  await expect(lamp).toHaveClass(/off/);
  await lamp.click();
  await expect(lamp).not.toHaveClass(/off/);
  await expect(lamp.locator('.lf-hint')).toHaveText('Tap to turn off');
  expect(problems).toEqual([]);
});

test('photography show-all and lightbox work', async ({ page }) => {
  const problems = await openChecked(page, '/photography.html');
  const firstGrid = page.locator('.diary-grid').first();
  await firstGrid.scrollIntoViewIfNeeded();
  const visibleBefore = await firstGrid.locator('img:visible').count();
  const showAll = page.getByRole('button', { name: 'Show all photos' }).first();
  await showAll.click();
  await expect.poll(() => firstGrid.locator('img:visible').count()).toBeGreaterThan(visibleBefore);

  await firstGrid.locator('img:visible').first().click();
  const lightbox = page.locator('#lightbox');
  await expect(lightbox).toHaveClass(/open/);
  await expect(lightbox.locator('img')).toBeVisible();
  const countBefore = await lightbox.locator('.lightbox-count').textContent();
  await lightbox.getByRole('button', { name: 'Next photo' }).click();
  await expect.poll(() => lightbox.locator('.lightbox-count').textContent()).not.toBe(countBefore);
  await lightbox.getByRole('button', { name: 'Close' }).click();
  await expect(lightbox).not.toHaveClass(/open/);
  expect(problems).toEqual([]);
});
