import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = path.resolve(fileURLToPath(new URL('../test-results/', import.meta.url)));
await mkdir(root, { recursive: true });
const data = await mkdtemp(path.join(root, 'ui-data-'));
const proc = spawn(process.execPath, ['server.mjs'], { cwd: new URL('../', import.meta.url), env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: data }, stdio: ['ignore', 'pipe', 'pipe'] });
const base = await new Promise((resolve, reject) => { proc.stdout.on('data', chunk => { const url = chunk.toString().match(/http:\/\/[^\s]+/); if (url) resolve(url[0]); }); proc.once('error', reject); });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [], report = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base); await page.waitForSelector('#connection:not(.error)');
  await page.waitForFunction(() => document.querySelector('#connection').textContent.includes('автоматически'));
  for (const [width, height] of [[1440,1000],[768,1024],[390,844],[320,760]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      const images = [...document.images].filter(image => image.getAttribute('src'));
      for (const image of images) image.loading = 'eager';
      await Promise.all(images.map(image => image.decode()));
    });
    const dimensions = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, broken: [...document.images].filter(i => i.getAttribute('src') && !i.naturalWidth).map(i => i.src) }));
    assert.ok(dimensions.document <= width, `Horizontal overflow at ${width}: ${dimensions.document}`);
    assert.deepEqual(dimensions.broken, []);
    const arrows = await page.evaluate(() => ({
      symbols: /[↗↘↙→↑]/.test(document.querySelector('main').innerText),
      icons: document.querySelectorAll('.icon-arrow').length,
    }));
    assert.equal(arrows.symbols, false, 'The site must not contain arrow symbols');
    assert.equal(arrows.icons, 0, 'The site must not contain arrow icons');
    if (width <= 650) {
      const cards = await page.locator('.salad-card').evaluateAll(elements => elements.map(element => { const r = element.getBoundingClientRect(); return { x:r.x, width:r.width, height:r.height }; }));
      for (const card of cards) assert.deepEqual(card, cards[0], `Salad cards must have equal size in one column at ${width}px`);
    }
    report.push(dimensions);
    if (width === 1440 || width === 390) {
      await page.screenshot({ path: path.join(root, `preview-${width}.png`), fullPage: true });
      await page.locator('.hero').screenshot({ path: path.join(root, `hero-${width}.png`) });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-salad="Оливье"]').click();
  await page.locator('input[name=name]').fill('Тестовый гость');
  await page.locator('#save-entry').click();
  await page.waitForFunction(() => !document.querySelector('#entry-dialog').open);
  await page.getByText('Тестовый гость принесёт').waitFor();
  await page.reload();
  await page.locator('.salad-card [data-edit]').waitFor();
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await other.goto(base);
  await other.getByRole('button', { name: 'Уже забили' }).waitFor();
  assert.equal(await other.locator('.salad-card [data-edit]').count(), 0);
  await page.locator('.salad-card [data-edit]').click();
  await page.locator('input[name=title]').fill('Фирменный');
  await page.locator('#save-entry').click();
  await page.waitForFunction(() => !document.querySelector('#entry-dialog').open);
  await page.locator('[data-salad="Оливье"]').waitFor();
  await page.locator('[data-drink="Шампанское"]').click();
  assert.equal(await page.locator('input[name=title]').inputValue(), 'Шампанское');
  await page.locator('textarea[name=note]').fill('2 бутылки');
  await page.locator('#save-entry').click();
  await page.waitForFunction(() => !document.querySelector('#entry-dialog').open);
  await page.locator('.drink-card [data-edit]').waitFor();
  await other.reload();
  await other.locator('.drink-card button:disabled').waitFor();
  assert.equal(await other.locator('.drink-card [data-edit]').count(), 0);
  await page.locator('.drink-card [data-edit]').click();
  await page.locator('input[name=title]').fill('Лимонад');
  await page.locator('#save-entry').click();
  await page.waitForFunction(() => !document.querySelector('#entry-dialog').open);
  await page.locator('[data-drink="Шампанское"]').waitFor();
  await other.reload();
  for (const [kind, title, status] of [
    ['salad', 'Фирменный', 'Готовит Тестовый гость'],
    ['drink', 'Лимонад', 'Принесёт Тестовый гость · 2 бутылки'],
  ]) {
    for (const viewer of [page, other]) {
      const grid = viewer.locator(`#${kind}s`);
      const card = grid.locator(`.${kind}-card`).filter({ has: viewer.getByRole('heading', { name: title, exact: true }) });
      await card.waitFor();
      assert.equal(await card.locator('.status').textContent(), status);
      await card.scrollIntoViewIfNeeded();
      await card.locator('img').evaluate(image => image.decode());
      assert.equal(await card.locator('img').getAttribute('src'), `/assets/${kind}-guest.webp`);
      assert.equal(await card.locator('[data-edit]').count(), viewer === page ? 1 : 0);
      assert.equal(await grid.locator(`:scope > :last-child [data-add="${kind}"]`).count(), 1);
    }
  }
  await page.locator('[data-add="drink"]').click();
  await page.locator('input[name=title]').fill('Морс <домашний>');
  await page.locator('textarea[name=note]').fill('5');
  await page.locator('#save-entry').click();
  const mors = page.locator('.drink-card').filter({ hasText: 'Морс <домашний>' });
  await mors.getByText('Принесёт Тестовый гость · 5 бутылок').waitFor();
  assert.equal(await page.locator('#drinks > :last-child [data-add="drink"]').count(), 1);
  await mors.locator('[data-edit]').click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#delete-entry').click();
  await mors.waitFor({ state: 'detached' });
  await page.locator('[data-add="activity"]').click();
  await page.locator('input[name=title]').fill('<img src=x onerror=alert(1)>');
  await page.locator('#save-entry').click();
  await page.waitForFunction(() => !document.querySelector('#entry-dialog').open);
  assert.equal(await page.locator('.activity-card img').count(), 0);
  await page.locator('#channel-button').click();
  assert.equal(await page.locator('#tv-title').innerText(), 'Новогодний\nмюзикл');
  await page.locator('[data-photo="1"]').click();
  assert.equal(await page.locator('#photo-dialog').evaluate(e => e.open), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#photo-dialog').evaluate(e => e.open), false);
  assert.deepEqual(errors, []);
  await writeFile(path.join(root, 'ui-report.json'), JSON.stringify({ viewports: report, errors, checks: ['reserve salad', 'reload preserves owner', 'other guest sees booking', 'other guest cannot edit', 'change frees salad', 'guest cards before add buttons', 'bottle count', 'delete guest drink', 'HTML rendered as text', 'TV channels', 'photo lightbox and Escape'] }, null, 2));
  console.log('UI checks passed at 320, 390, 768, 1440 px. Screenshots saved in test-results.');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => { proc.once('exit', resolve); proc.kill(); });
  if (!path.resolve(data).startsWith(root + path.sep)) throw new Error('Unsafe cleanup');
  await rm(data, { recursive: true, force: true });
}
