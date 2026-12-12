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
  await expect(page.locator('.tool')).toHaveCount(13);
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

// A synthetic "phone photo": a yellow-cast sheet with a shadow, shot at an angle on a dark brown table.
async function fakePhoto(page) {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
    const g = c.getContext('2d');
    g.fillStyle = '#5b4026'; g.fillRect(0, 0, 1200, 900);
    const Q = [[250, 110], [960, 170], [905, 810], [190, 735]];
    const grad = g.createLinearGradient(190, 0, 960, 0);
    grad.addColorStop(0, '#d9c58f'); grad.addColorStop(0.5, '#f0dfae'); grad.addColorStop(1, '#bfa874'); // yellow paper + shadow on the right
    g.fillStyle = grad; g.beginPath(); Q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 7;
    for (let i = 0; i < 9; i++) { const t = 0.16 + i * 0.08; const a = [250 + (190 - 250) * t + 60, 110 + (735 - 110) * t], b = [960 + (905 - 960) * t - 80, 170 + (810 - 170) * t]; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    return c.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

test('scan: finds the sheet, flattens it, removes yellow cast and shadow', async ({ page }) => {
  const buffer = await fakePhoto(page);
  await page.goto('/#/scan');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles([{ name: 'photo.png', mimeType: 'image/png', buffer }]);
  await expect(page.locator('#res')).toBeVisible();
  await expect(page.locator('.hd')).toHaveCount(4);

  // auto-detected corners are near the real sheet corners (normalised)
  const corners = await page.$$eval('.hd', (hs) => hs.map((h) => [parseFloat(h.style.left) / 100, parseFloat(h.style.top) / 100]));
  const truth = [[250 / 1200, 110 / 900], [960 / 1200, 170 / 900], [905 / 1200, 810 / 900], [190 / 1200, 735 / 900]];
  corners.forEach(([x, y], i) => { expect(Math.abs(x - truth[i][0])).toBeLessThan(0.03); expect(Math.abs(y - truth[i][1])).toBeLessThan(0.03); });

  // result: paper is white & neutral edge to edge, ink stays dark, aspect ≈ real sheet
  const st = await page.evaluate(() => {
    const cv = document.querySelector('#res'), g = cv.getContext('2d'), w = cv.width, h = cv.height;
    const px = (x, y) => g.getImageData(Math.round(x * w), Math.round(y * h), 1, 1).data;
    const probes = [[0.04, 0.04], [0.5, 0.03], [0.96, 0.04], [0.04, 0.96], [0.96, 0.96], [0.97, 0.5]].map(([x, y]) => px(x, y));
    const all = g.getImageData(0, 0, w, h).data; let min = 255;
    for (let i = 0; i < all.length; i += 4) min = Math.min(min, all[i]);
    return { w, h, probes: probes.map((p) => [p[0], p[1], p[2]]), min };
  });
  for (const [r, g, b] of st.probes) { expect(Math.min(r, g, b)).toBeGreaterThan(235); expect(Math.abs(r - b)).toBeLessThan(14); }
  expect(st.min).toBeLessThan(110);
  expect(st.w / st.h).toBeGreaterThan(0.95); expect(st.w / st.h).toBeLessThan(1.25);
  await expect(page).toHaveScreenshot('scan.png');

  const f = await download(page, () => page.click('#pdf'));
  const d = await PDFDocument.load(f.buf);
  expect(d.getPageCount()).toBe(1);
  expect(f.buf.length).toBeGreaterThan(20000);
});

test('scan: dragging a corner handle changes the result', async ({ page }) => {
  const buffer = await fakePhoto(page);
  await page.goto('/#/scan');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles([{ name: 'photo.png', mimeType: 'image/png', buffer }]);
  await expect(page.locator('.hd')).toHaveCount(4);
  const before = await page.$eval('#res', (c) => c.toDataURL());
  const hd = await page.locator('.hd >> nth=2').boundingBox();
  await page.mouse.move(hd.x + hd.width / 2, hd.y + hd.height / 2);
  await page.mouse.down();
  await page.mouse.move(hd.x - 120, hd.y - 120, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  expect(await page.$eval('#res', (c) => c.toDataURL())).not.toBe(before);
});

test('scan: black & white mode gives a clean 1-bit-looking page, PDF export works', async ({ page }) => {
  const buffer = await fakePhoto(page);
  await page.goto('/#/scan');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles([{ name: 'photo.png', mimeType: 'image/png', buffer }]);
  await expect(page.locator('.hd')).toHaveCount(4);
  await page.click('#modes [data-k=bw]');
  await page.waitForTimeout(250);
  const ratio = await page.$eval('#res', (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let pure = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 25 || d[i] > 230) pure++; return pure / (d.length / 4); });
  expect(ratio).toBeGreaterThan(0.97);
  await expect(page).toHaveScreenshot('scan-bw.png');
  const f = await download(page, () => page.click('#pdf'));
  expect(await pages(f.buf)).toBe(1);
});

test('scan: ruled-line removal wipes straight lines but keeps pen strokes crossing them', async ({ page }) => {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 700;
    const g = c.getContext('2d'); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 1000, 700);
    g.strokeStyle = '#8fa8c8'; g.lineWidth = 3;
    for (let y = 60; y < 700; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(1000, y); g.stroke(); }
    for (let x = 60; x < 1000; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 700); g.stroke(); }
    g.strokeStyle = '#101030'; g.lineWidth = 9; g.beginPath(); g.moveTo(215, 272); g.lineTo(215, 328); g.stroke(); // short pen stroke crossing the line y=300
    return c.toDataURL('image/png');
  });
  await page.goto('/#/scan');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#add')]);
  await fc.setFiles([{ name: 'ruled.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') }]);
  await expect(page.locator('#res')).toBeVisible();
  const probe = () => page.$eval('#res', (cv) => { const g = cv.getContext('2d'), s = cv.width / 1000; const L = (x, y) => { const p = g.getImageData(Math.round(x * s), Math.round(y * s), 1, 1).data; return (p[0] + p[1] + p[2]) / 3; }; return { line: L(500, 300), ink: L(215, 280), inkOnLine: L(215, 300) }; });
  await page.uncheck('#lines'); await page.waitForTimeout(250);
  const before = await probe();
  expect(before.line).toBeLessThan(235);
  await page.check('#lines'); await page.waitForTimeout(350);
  const after = await probe();
  expect(after.line).toBeGreaterThan(245);
  expect(after.ink).toBeLessThan(120);
  expect(after.inkOnLine).toBeLessThan(120);
});

/* ------------------------------ utilities ------------------------------ */
/** Advanced QR options are collapsed by default: open the panel and every group inside it. */
async function openAdv(page) {
  if (!(await page.locator('#adv').evaluate((d) => d.open))) await page.click('#adv > summary');
  await page.evaluate(() => document.querySelectorAll('#adv details').forEach((d) => { d.open = true; }));
}

async function readQr(page, buffer, name = 'qr.png') {
  await page.goto('/#/qrread');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#pick')]);
  await fc.setFiles([{ name, mimeType: 'image/png', buffer }]);
  await expect(page.locator('#out .card').first()).toBeVisible({ timeout: 20000 });
}

test('qr: every layout preset produces a code that decodes back to the same text', async ({ page }) => {
  const text = 'https://example.com/xin-chao?x=1&ten=Nguyễn Văn A';
  await page.goto('/#/qr');
  await page.fill('#f-url-url', text);
  const presets = await page.locator('#presets button').evaluateAll((b) => b.map((x) => x.dataset.p));
  expect(presets.length).toBeGreaterThanOrEqual(8);
  for (const p of presets) {
    await page.click(`#presets button[data-p="${p}"]`);
    await expect(page.locator('#dpng')).toBeEnabled();
    const f = await download(page, () => page.click('#dpng'));
    expect(f.name).toBe('qr-url.png');
    await readQr(page, f.buf);
    await expect(page.locator('#out textarea').first(), `preset ${p}`).toHaveValue(text);
    await page.goto('/#/qr'); await page.fill('#f-url-url', text);
  }
});

test('qr: logo forces level H, gradient + all dot shapes still scan; snapshot', async ({ page }) => {
  const logo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
  await page.goto('/#/qr');
  await page.fill('#f-url-url', 'https://example.com/logo-test');
  await openAdv(page);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#logo')]);
  await fc.setFiles([{ name: 'l.png', mimeType: 'image/png', buffer: logo }]);
  await expect(page.locator('#info')).toContainText('H · 30%');
  await page.click('#presets button[data-p="Gradient"]');
  await expect(page.locator('#warn .note')).toHaveCount(0); // dark dots on a white background: no warning
  await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { e.scrollTop = 0; }));
  await expect(page).toHaveScreenshot('qr.png');
  const bad = [];
  for (const shape of ['square', 'rounded', 'dots', 'diamond', 'liquid', 'vbars', 'hbars']) {
    await page.goto('/#/qr');
    await page.fill('#f-url-url', 'https://example.com/logo-test');
    await openAdv(page);
    const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#logo')]);
    await fc2.setFiles([{ name: 'l.png', mimeType: 'image/png', buffer: logo }]);
    await page.click('#presets button[data-p="Gradient"]');
    await openAdv(page);
    await page.click(`[data-grp=shape] [data-v="${shape}"]`);
    const f = await download(page, () => page.click('#dpng'));
    await page.goto('/#/qrread');
    const [fc3] = await Promise.all([page.waitForEvent('filechooser'), page.click('#pick')]);
    await fc3.setFiles([{ name: 'q.png', mimeType: 'image/png', buffer: f.buf }]);
    await page.locator('#out .card, #out .err').first().waitFor({ timeout: 20000 });
    const got = await page.locator('#out textarea').first().inputValue({ timeout: 500 }).catch(() => null);
    if (got !== 'https://example.com/logo-test') bad.push(shape);
  }
  expect(bad, 'shapes that failed to scan with logo + gradient').toEqual([]);
});

test('qr: layouts are shown as pictures and advanced options stay collapsed until asked for', async ({ page }) => {
  await page.goto('/#/qr');
  await expect(page.locator('#presets .pcard')).toHaveCount(8);
  await expect(page.locator('#presets .pcard svg')).toHaveCount(8); // every layout has a live thumbnail
  await expect(page.locator('#presets .pcard[aria-pressed=true]')).toHaveAttribute('data-p', 'Cổ điển');
  expect(await page.locator('#adv').evaluate((d) => d.open)).toBe(false);
  await expect(page.locator('#ecc')).toBeHidden();
  await page.click('#presets .pcard:has-text("Chấm tròn")');
  await expect(page.locator('#presets .pcard[aria-pressed=true]')).toHaveAttribute('data-p', 'Chấm tròn');
  await page.click('#adv > summary');
  await expect(page.locator('[data-grp=shape] .vopt svg')).toHaveCount(7); // option buttons are illustrated too
  await expect(page.locator('[data-grp=eyeOuter] .vopt svg')).toHaveCount(4);
  await page.click('[data-grp=shape] .vopt:has-text("Kim cương")');
  await expect(page.locator('#presets .pcard[aria-pressed=true]')).toHaveCount(0); // hand-tuned = custom
});

test('qr: on desktop the preview column stays in view while the options scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/#/qr');
  await openAdv(page); // makes the middle column long
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(h).toBeGreaterThan(1400);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const pv = await page.locator('#pv').boundingBox(), dl = await page.locator('#dpng').boundingBox();
  expect(pv.y).toBeGreaterThanOrEqual(0); expect(pv.y + pv.height).toBeLessThanOrEqual(800);
  expect(dl.y).toBeGreaterThanOrEqual(0); expect(dl.y + dl.height).toBeLessThanOrEqual(800);
});

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('no sideways scrolling; nav is a swipe strip; QR preview + download stay on screen', async ({ page }) => {
    for (const route of ['#/', '#/qr', '#/qrread', '#/unixtime', '#/base64', '#/scan', '#/images']) {
      await page.goto('/' + route);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
    }
    await page.goto('/#/qr');
    const nav = await page.locator('.side').boundingBox();
    expect(nav.height).toBeLessThan(80); // one row, not a wall of links
    await page.evaluate(() => window.scrollTo(0, 900));
    const dl = await page.locator('#dpng').boundingBox();
    expect(dl.y).toBeGreaterThanOrEqual(0); expect(dl.y + dl.height).toBeLessThanOrEqual(844); // still reachable after scrolling
    await expect(page.locator('#pv svg')).toBeVisible();
  });
});

test('site: favicon, manifest and Vercel analytics are wired up', async ({ page, request }) => {
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto('/#/');
  await expect(page.locator('link[rel=icon][type="image/svg+xml"]')).toHaveCount(1);
  for (const href of ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/site.webmanifest', '/icon-192.png', '/icon-512.png']) {
    const r = await request.get(href); expect(r.ok(), href).toBeTruthy();
  }
  await expect(page.locator('script[src*="_vercel/insights"]')).toHaveCount(1);
});

test('qr reader: finds several codes in one picture and classifies Wi-Fi', async ({ page }) => {
  // make two codes through the generator, then paste them side by side into one image
  const grab = async (type, fill) => { await page.goto('/#/qr'); if (type) await page.click(`#types button:text-is("${type}")`); await fill(); return (await download(page, () => page.click('#dpng'))).buf.toString('base64'); };
  const a = await grab('Wi‑Fi', async () => { await page.fill('#f-wifi-ssid', 'Quan Cafe'); await page.fill('#f-wifi-pass', 'mat;khau:1'); });
  const b = await grab('Văn bản', async () => { await page.fill('#f-text-text', 'MÃ SỐ 2'); });
  await page.goto('/#/qrread');
  const sheet = await page.evaluate(async ([x, y]) => {
    const load = (d) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + d; });
    const [i1, i2] = await Promise.all([load(x), load(y)]);
    const c = document.createElement('canvas'); c.width = 2200; c.height = 1100; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2200, 1100);
    g.drawImage(i1, 40, 40, 1000, 1000); g.drawImage(i2, 1160, 40, 1000, 1000); return c.toDataURL('image/png').split(',')[1];
  }, [a, b]);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#pick')]);
  await fc.setFiles([{ name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(sheet, 'base64') }]);
  await expect(page.locator('#out .card')).toHaveCount(2, { timeout: 30000 });
  const all = (await page.locator('#out').innerText()) + '\n' + (await page.locator('#out textarea').evaluateAll((a) => a.map((t) => t.value).join('\n')));
  expect(all).toContain('Wi‑Fi'); expect(all).toContain('Quan Cafe'); expect(all).toContain('mat;khau:1'); expect(all).toContain('MÃ SỐ 2');
  await expect(page).toHaveScreenshot('qrread.png');
});

test('qr reader: reports a clear error when the picture has no QR', async ({ page }) => {
  await page.goto('/#/qrread');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#pick')]);
  await fc.setFiles([{ name: 'x.png', mimeType: 'image/png', buffer: png }]);
  await expect(page.locator('#out .err')).toContainText('Không tìm thấy');
});

test('unix time: seconds / ms detection, timezone, and reverse conversion', async ({ page }) => {
  await page.goto('/#/unixtime');
  await page.fill('#ts', '1700000000');
  const out = page.locator('#ts-out');
  await expect(out).toContainText('giây');
  await expect(out).toContainText('2023-11-14 22:13:20.000'); // UTC
  await expect(out).toContainText('2023-11-15 05:13:20.000'); // Asia/Ho_Chi_Minh
  await expect(out).toContainText('2023-11-15T05:13:20.000+07:00');
  await expect(out).toContainText('Wed, 15 Nov 2023 05:13:20 +0700');
  await expect(out).toContainText('2023-W46');
  await page.fill('#ts', '1700000000123');
  await expect(out).toContainText('mili giây');
  await expect(out).toContainText('22:13:20.123');
  await page.fill('#ts', '1700000000123456789');
  await expect(out).toContainText('nano giây');
  await page.fill('#ts', 'abc'); await expect(out.locator('.err')).toBeVisible();
  await page.selectOption('#tz', 'America/New_York'); await page.fill('#ts', '1700000000');
  await expect(out).toContainText('2023-11-14 17:13:20.000');
  // ngày giờ → timestamp, Vietnam time
  await page.selectOption('#tz', 'Asia/Ho_Chi_Minh');
  await page.fill('#dt', '2023-11-15T05:13:20');
  await expect(page.locator('#dt-out')).toContainText('1700000000');
  // DST: 2024-03-10 03:00 in New York is already EDT (UTC-4) → 07:00 UTC
  await page.selectOption('#tz', 'America/New_York'); await page.fill('#dt', '2024-03-10T03:00');
  await expect(page.locator('#dt-out')).toContainText('1710054000');
  await page.fill('#bulk', '0\n1700000000\nxyz');
  await expect(page.locator('#bulk-out tbody tr')).toHaveCount(3);
  await expect(page.locator('#bulk-out')).toContainText('1970-01-01');
  await page.fill('#ts', '1700000000'); await page.selectOption('#tz', 'Asia/Ho_Chi_Minh');
  await expect(page).toHaveScreenshot('unixtime.png', { mask: [page.locator('#now-s'), page.locator('#now-ms'), page.locator('#dt'), page.locator('#ts-out > *').filter({ hasText: 'So với hiện tại' })] , maxDiffPixelRatio: 0.03 });
});

test('base64: text round trip incl. UTF-8, url-safe, wrap, tolerant decode and errors', async ({ page }) => {
  await page.goto('/#/base64');
  await page.fill('#in', 'Xin chào ✓');
  await expect(page.locator('#out')).toHaveValue('WGluIGNow6BvIOKckw==');
  await page.check('#us'); await page.uncheck('#pd'); await page.fill('#in', '??>>~~');
  await expect(page.locator('#out')).toHaveValue('Pz8-Pn5-'); // url-safe (+→-, /→_)
  await page.uncheck('#us'); await expect(page.locator('#out')).toHaveValue('Pz8+Pn5+');
  await page.fill('#in', 'a'.repeat(100)); await page.selectOption('#wr', '76');
  expect((await page.inputValue('#out')).split('\n')[0].length).toBe(76);
  await page.selectOption('#wr', '0'); await page.check('#pd'); await page.check('#du'); await page.fill('#in', 'hi');
  await expect(page.locator('#out')).toHaveValue('data:text/plain;base64,aGk=');
  await page.uncheck('#du');
  await page.click('[data-m=dec]');
  await page.fill('#in', ' WGluIGNo\nw6BvIOKckw ');       // whitespace + missing padding
  await expect(page.locator('#out')).toHaveValue('Xin chào ✓');
  await page.fill('#in', 'Pz8-Pn5-'); await expect(page.locator('#out')).toHaveValue('??>>~~');
  await page.fill('#in', 'abc$def'); await expect(page.locator('.err')).toContainText('vị trí 4');
  await page.fill('#in', 'A'); await expect(page.locator('.err')).toContainText('không hợp lệ');
  await expect(page).toHaveScreenshot('base64.png');
});

test('base64: binary file round trip with image preview and download', async ({ page }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.goto('/#/base64');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#pickf')]);
  await fc.setFiles([{ name: 'dot.png', mimeType: 'image/png', buffer: png }]);
  await expect(page.locator('#out')).toHaveValue(png.toString('base64'));
  await page.click('#swap'); // result → input, switch to decode
  await expect(page.locator('#prev img')).toBeVisible();
  const f = await download(page, () => page.click('#dl'));
  expect(f.name).toBe('giai-ma.png');
  expect(Buffer.compare(f.buf, png)).toBe(0);
});
