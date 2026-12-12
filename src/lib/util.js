import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtSize(b) {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
  return (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
}
export const baseName = (n) => n.replace(/\.[^.]+$/, '');
export const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name);

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' });
export const preview = (blob) => window.open(URL.createObjectURL(blob), '_blank');

export function pickFiles(accept, multiple = true) {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...i.files]);
    i.click();
  });
}

export function readBuf(file) { return file.arrayBuffer(); }

/** Open with pdf.js. Returns {doc, needsPassword} */
export async function openPdfjs(file, password) {
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, password });
  return task.promise;
}

export async function renderPage(doc, n, { width, scale } = {}) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const s = scale ?? (width ? width / base.width : 1);
  const vp = page.getViewport({ scale: s });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  return canvas;
}

/** Render thumbs lazily into the given container buttons: [{el, n}] */
export function lazyThumbs(doc, items, width = 220) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const it = e.target._it;
      renderPage(doc, it.n, { width }).then((cv) => { it.el.prepend(cv); it.el.dataset.ready = '1'; }).catch(() => {});
    }
  }, { rootMargin: '200px' });
  for (const it of items) { it.el._it = it; io.observe(it.el); }
  return io;
}

/** "1-4, 6, 9-" → sorted unique page numbers (1-based). Throws on bad input. */
export function parseRanges(text, max) {
  const out = [];
  const t = text.trim().toLowerCase();
  if (!t || t === 'tất cả' || t === 'all') { for (let i = 1; i <= max; i++) out.push(i); return out; }
  for (const part of t.split(/[,;]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d*)\s*-\s*(\d*)$/) || p.match(/^(\d+)$/);
    if (!m) throw new Error(`Khoảng trang không hợp lệ: "${p}"`);
    let a, b;
    if (m.length === 2) a = b = +m[1];
    else { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : max; }
    if (a < 1 || b > max || a > b) throw new Error(`Trang "${p}" nằm ngoài phạm vi 1–${max}`);
    for (let i = a; i <= b; i++) out.push(i);
  }
  return out;
}
/** Parse "1-4, 5-9" into groups (arrays). */
export function parseGroups(text, max) {
  const groups = [];
  for (const part of text.split(/[;,]+/)) { if (part.trim()) groups.push(parseRanges(part, max)); }
  if (!groups.length) throw new Error('Hãy nhập ít nhất một khoảng trang');
  return groups;
}
export const rangeLabel = (pages) => {
  if (!pages.length) return '';
  const r = []; let s = pages[0], p = s;
  for (const n of pages.slice(1).concat([null])) {
    if (n === p + 1) { p = n; continue; }
    r.push(s === p ? `${s}` : `${s}–${p}`); s = p = n;
  }
  return r.join(', ');
};

/** Busy overlay */
export async function busy(text, fn) {
  const o = document.createElement('div');
  o.className = 'prog';
  o.setAttribute('role', 'status');
  o.innerHTML = `<div><div class="spin"></div><div class="msg">${esc(text)}</div><div class="small pr"></div></div>`;
  document.body.appendChild(o);
  const setP = (t) => { o.querySelector('.pr').textContent = t; };
  try { return await fn(setP); } finally { o.remove(); }
}

export function msg(root, kind, text) {
  let box = root.querySelector('.msgbox');
  if (!box) { box = document.createElement('div'); box.className = 'msgbox'; box.setAttribute('aria-live', 'polite'); root.prepend(box); }
  box.innerHTML = text ? `<div class="${kind}">${esc(text)}</div>` : '';
}

export function bindDrop(el, onFiles) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); onFiles([...e.dataTransfer.files]); });
}

export const ICON = {
  home: '<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  img: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  merge: '<path d="M8 3v6a4 4 0 0 0 4 4h0a4 4 0 0 1 4 4v4"/><path d="M16 3v6a4 4 0 0 1-4 4"/>',
  split: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  rot: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  dl: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h3M21 17v4h-1"/>',
  qrscan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8" y="8" width="3" height="3"/><rect x="13" y="8" width="3" height="3"/><rect x="8" y="13" width="3" height="3"/><path d="M13 13h3v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
export const svg = (name, { size = 18, color = 'currentColor', sw = 2 } = {}) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

/** Shared "current file" chip with Đổi tệp */
export function fileChip(name, meta) {
  return `<div class="filechip"><div class="badge">PDF</div><div style="min-width:0"><div style="font-size:14px;font-weight:500;overflow-wrap:anywhere">${esc(name)}</div><div class="small">${esc(meta)}</div></div><button class="btn2" data-act="change" style="min-height:36px">Đổi tệp</button></div>`;
}
