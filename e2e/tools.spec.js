import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import pl from 'pdf-lib-plus-encrypt';
const { PDFDocument } = pl;

const dir = path.dirname(fileURLToPath(import.meta.url));
const A = path.join(dir, 'fixtures/a.pdf'); // 5 pages
const B = path.join(dir, 'fixtures/b.pdf'); // 3 pages

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  // fonts come from Google Fonts at runtime; keep snapshots deterministic offline
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
});

async function pickPdf(page, url, trigger, files) {
  await page.goto(url);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(trigger)]);
  await fc.setFiles(files);
}
async function download(page, click) {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) };
}
const pages = async (buf) => (await PDFDocument.load(buf)).getPageCount();
const settle = (page) => page.waitForFunction(() => document.querySelectorAll('.pgbtn:not([data-ready])').length === 0 || !document.querySelector('.pgbtn'), null, { timeout: 15000 }).catch(() => {});

test('home: drop zone and tool grid', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('heading', { name: 'Bạn muốn làm gì với PDF hôm nay?' })).toBeVisible();
  await expect(page.locator('.tool')).toHaveCount(8);
  await page.fill('#q', 'nén');
  await expect(page.locator('.tool')).toHaveCount(1);
  await page.fill('#q', '');
  await expect(page).toHaveScreenshot('home.png');
});

test('merge: 2 files, keep range 1-2 of first', async ({ page }) => {
  await pickPdf(page, '/#/merge', '#add', [A, B]);
  await expect(page.locator('.listrow')).toHaveCount(2);
  await expect(page.locator('.thumbbox img')).toHaveCount(2);
  await page.fill('.rng >> nth=0', '1-2');
  await expect(page.locator('#s2')).toHaveText('5');
  await expect(page).toHaveScreenshot('merge.png');
  const f = await download(page, () => page.click('#go'));
  expect(f.name).toBe('ghep.pdf');
  expect(await pages(f.buf)).toBe(5);
});

test('split: ranges to zip', async ({ page }) => {
  await pickPdf(page, '/#/split', '#pk', A);
  await page.fill('#inp', '1-2, 3-5');
  await expect(page.locator('#outs .row')).toHaveCount(2);
  await settle(page);
  await expect(page).toHaveScreenshot('split.png');
  const f = await download(page, () => page.click('#go'));
  const zip = await JSZip.loadAsync(f.buf);
  const names = Object.keys(zip.files).sort();
  expect(names).toHaveLength(2);
  expect(await pages(await zip.files[names[0]].async('uint8array'))).toBe(2);
  expect(await pages(await zip.files[names[1]].async('uint8array'))).toBe(3);
});

test('rotate: first page 90°', async ({ page }) => {
  await pickPdf(page, '/#/rotate', '#pk', A);
  await page.click('.pgbtn >> nth=0');
  await expect(page.locator('#ch')).toHaveText('1 / 5');
  await settle(page);
  await expect(page).toHaveScreenshot('rotate.png');
  const f = await download(page, () => page.click('#go'));
  const d = await PDFDocument.load(f.buf);
  expect(d.getPage(0).getRotation().angle).toBe(90);
  expect(d.getPage(1).getRotation().angle).toBe(0);
});

test('watermark: Vietnamese text on all pages', async ({ page }) => {
  await pickPdf(page, '/#/watermark', '#pk', A);
  await expect(page.locator('#stage canvas')).toBeVisible();
  await expect(page.locator('.wm')).toHaveText('BẢN NHÁP – KHÔNG SAO CHÉP');
  await expect(page).toHaveScreenshot('watermark.png');
  const f = await download(page, () => page.click('#go'));
  expect(await pages(f.buf)).toBe(5);
  expect(f.buf.length).toBeGreaterThan(fs.statSync(A).size); // font + text embedded
});

test('protect: output is encrypted', async ({ page }) => {
  await pickPdf(page, '/#/protect', '#pk', A);
  await page.fill('#pw1', 'Abcd1234!');
  await page.fill('#pw2', 'Abcd1234!');
  await expect(page).toHaveScreenshot('protect.png');
  const f = await download(page, () => page.click('#go'));
  expect(f.buf.toString('latin1')).toContain('/Encrypt');
  await expect(PDFDocument.load(f.buf)).rejects.toThrow(/encrypt/i);
});

test('protect: mismatched passwords are rejected', async ({ page }) => {
  await pickPdf(page, '/#/protect', '#pk', A);
  await page.fill('#pw1', 'Abcd1234!');
  await page.fill('#pw2', 'different');
  await page.click('#go');
  await expect(page.locator('.err')).toContainText('không khớp');
});

test('compress: produces result panel and valid pdf', async ({ page }) => {
  await pickPdf(page, '/#/compress', '#pk', A);
  await page.click('#go');
  await expect(page.locator('#dl')).toBeVisible();
  await expect(page).toHaveScreenshot('compress.png', { mask: [page.locator('#res')] });
  const f = await download(page, () => page.click('#dl'));
  expect(await pages(f.buf)).toBe(5);
});

test('pdf2img: selected pages to zip of png', async ({ page }) => {
  await pickPdf(page, '/#/pdf2img', '#pk', A);
  await page.click('#none');
  await page.click('.pgbtn >> nth=0');
  await page.click('.pgbtn >> nth=2');
  await page.locator('#fm button').nth(1).click();
  await expect(page.locator('#go')).toHaveText('Xuất 2 ảnh');
  await settle(page);
  await expect(page).toHaveScreenshot('pdf2img.png');
  const f = await download(page, () => page.click('#go'));
  const zip = await JSZip.loadAsync(f.buf);
  const names = Object.keys(zip.files);
  expect(names).toHaveLength(2);
  expect(names.every((n) => n.endsWith('.png'))).toBe(true);
});

test('images: two PNGs become a 2-page A4 pdf', async ({ page }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.goto('/#/images');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles([{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
  await expect(page.locator('.pg')).toHaveCount(2);
  await expect(page).toHaveScreenshot('images.png');
  const f = await download(page, () => page.click('#go'));
  const d = await PDFDocument.load(f.buf);
  expect(d.getPageCount()).toBe(2);
  expect(Math.round(d.getPage(0).getWidth())).toBe(595);
});

test('images: drag to reorder with pointer, and Alt+Arrow with keyboard', async ({ page }) => {
  const mk = (c) => Buffer.from(c, 'base64');
  const red = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await page.goto('/#/images');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles(['one.png', 'two.png', 'three.png'].map((name) => ({ name, mimeType: 'image/png', buffer: mk(red) })));
  const names = () => page.locator('.pg .small').allTextContents();
  expect(await names()).toEqual(['one.png', 'two.png', 'three.png']);

  const a = await page.locator('.pg >> nth=0').boundingBox();
  const c = await page.locator('.pg >> nth=2').boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 30, a.y + a.height / 2 + 10, { steps: 4 });
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 12 });
  await expect(page.locator('.ghost')).toBeVisible();
  await expect(page.locator('.ph')).toHaveCount(1);
  await expect(page).toHaveScreenshot('images-dragging.png', { mask: [page.locator('.ghost')] });
  await page.mouse.up();
  await expect(page.locator('.ghost, .landing')).toHaveCount(0);
  expect(await names()).toEqual(['two.png', 'three.png', 'one.png']);

  await page.locator('[data-pick="2"]').focus();
  await page.keyboard.press('Alt+ArrowLeft');
  expect(await names()).toEqual(['two.png', 'one.png', 'three.png']);
});

test('images: hovering a dragged item over a neighbour does not flicker', async ({ page }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.goto('/#/images');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles(['1', '2', '3', '4'].map((n) => ({ name: n + '.png', mimeType: 'image/png', buffer: png })));
  const a = await page.locator('.pg >> nth=0').boundingBox();
  const b = await page.locator('.pg >> nth=1').boundingBox();
  await page.evaluate(() => { window.__moves = 0; new MutationObserver((m) => (window.__moves += m.length)).observe(document.querySelector('#grid'), { childList: true }); });
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2, { steps: 3 });
  // enter neighbour's centre, then wiggle inside it for a while
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await page.mouse.move(cx, cy, { steps: 8 });
  for (let i = 0; i < 40; i++) await page.mouse.move(cx + ((i % 2) * 2 - 1) * 6, cy + ((i % 3) - 1) * 6);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__moves)).toBeLessThanOrEqual(2); // one swap (remove+insert), never ping-pong
  await page.mouse.up();
  await expect(page.locator('.landing, .ghost')).toHaveCount(0);
  expect(await page.locator('.pg .small').allTextContents()).toEqual(['2.png', '1.png', '3.png', '4.png']);
});
