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
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [], report = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(base); await page.waitForSelector('#connection:not(.error)');
  await page.waitForFunction(() => document.querySelector('#connection').textContent.includes('автоматически'));
  for (const [width, height] of [[1440,1000],[768,1024],[390,844],[320,760]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode().catch(() => {}))); });
    const dimensions = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, broken: [...document.images].filter(i => i.getAttribute('src') && !i.naturalWidth).map(i => i.src) }));
    assert.ok(dimensions.document <= width, `Horizontal overflow at ${width}: ${dimensions.document}`);
    assert.deepEqual(dimensions.broken, []);
    const arrows = await page.evaluate(() => ({
      symbols: /[↗↘↙→↑]/.test(document.querySelector('main').innerText),
      icons: [...document.querySelectorAll('.icon-arrow')].map(element => ({
        mask: getComputedStyle(element).maskImage || getComputedStyle(element).webkitMaskImage,
        width: element.getBoundingClientRect().width,
      })),
    }));
    assert.equal(arrows.symbols, false, 'Arrows must use SVG files rather than emoji-capable text');
    assert.ok(arrows.icons.length >= 15);
    for (const icon of arrows.icons) { assert.ok(icon.mask.includes('/assets/icons/') && icon.mask.includes('.svg')); assert.ok(icon.width > 0); }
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
  await page.locator('#other-drinks').getByText('Лимонад').waitFor();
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
  await writeFile(path.join(root, 'ui-report.json'), JSON.stringify({ viewports: report, errors, checks: ['reserve salad', 'reload preserves owner', 'other guest sees booking', 'other guest cannot edit', 'change frees salad', 'HTML rendered as text', 'TV channels', 'photo lightbox and Escape'] }, null, 2));
  console.log('UI checks passed at 320, 390, 768, 1440 px. Screenshots saved in test-results.');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => { proc.once('exit', resolve); proc.kill(); });
  if (!path.resolve(data).startsWith(root + path.sep)) throw new Error('Unsafe cleanup');
  await rm(data, { recursive: true, force: true });
}
