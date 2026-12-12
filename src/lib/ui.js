import { $, esc, svg, pickFiles, bindDrop, isPdf, fileChip, openPdfjs, fmtSize, msg } from './util.js';
import { store } from './store.js';

/** Standard two-column layout. Returns {work, panel}. */
export function shell(root, title, headRight = '') {
  root.innerHTML = `<section class="work"><div class="head"><div><div class="crumb"><a href="#/">Trang chủ</a> / ${esc(title)}</div><h1>${esc(title)}</h1></div><div class="row" id="hr">${headRight}</div></div><div class="stack" id="body" style="gap:18px"></div></section><aside class="panel" id="panel" hidden></aside>`;
  return { work: $('#body', root), panel: $('#panel', root), head: $('#hr', root), root };
}

/** Single-PDF flow: choose/drop a file (or take from home), open with pdf.js (asks password if needed), then call build. */
export function singlePdf(root, title, build, { needsPassword = false } = {}) {
  const ui = shell(root, title);
  const start = async (file) => {
    try {
      let pdf; let password;
      try { pdf = await openPdfjs(file); }
      catch (e) {
        if (e?.name === 'PasswordException' && !needsPassword) {
          password = prompt('Tệp này được bảo vệ bằng mật khẩu. Nhập mật khẩu để mở:');
          if (password == null) return;
          pdf = await openPdfjs(file, password);
        } else throw e;
      }
      ui.panel.hidden = false;
      ui.work.innerHTML = ''; ui.panel.innerHTML = ''; ui.head.innerHTML = '';
      const chip = document.createElement('div');
      chip.innerHTML = fileChip(file.name, `${pdf.numPages} trang · ${fmtSize(file.size)}`);
      $('[data-act=change]', chip).onclick = async () => { const [f] = await pickFiles('application/pdf', false); if (f) start(f); };
      ui.head.append(chip.firstElementChild);
      await build({ ...ui, file, pdf, password, restart: start });
    } catch (e) {
      ui.panel.hidden = true;
      chooser(ui, start);
      msg(ui.work, 'err', e?.name === 'PasswordException' ? 'Mật khẩu không đúng hoặc tệp được mã hoá.' : 'Không đọc được tệp PDF này: ' + (e?.message || e));
    }
  };
  const taken = store.take(isPdf)[0];
  if (taken) start(taken); else chooser(ui, start);
  return () => {};
}

export function chooser(ui, onFile, { accept = 'application/pdf', multiple = false, text = 'Kéo thả một tệp PDF vào đây' } = {}) {
  ui.work.innerHTML = `<div class="drop" id="dz"><div class="tico" style="width:64px;height:64px;border-radius:16px;background:var(--pri-l)">${svg('upload', { size: 30, color: '#2F5BEA' })}</div><div style="font-size:20px;font-weight:600">${text}</div><div class="hint">hoặc</div><button class="cta" id="pk" style="min-height:44px;padding:0 22px">Chọn tệp từ máy</button></div><div class="msgbox"></div>`;
  const handle = (fs) => { fs = fs.filter(accept.includes('image') ? () => true : isPdf); if (fs.length) onFile(multiple ? fs : fs[0]); };
  bindDrop($('#dz', ui.work), handle);
  $('#pk', ui.work).onclick = async () => handle(await pickFiles(accept, multiple));
}

/**
 * Pointer-based drag-to-reorder: floating ghost, dashed placeholder, FLIP animation of siblings,
 * edge auto-scroll, long-press on touch. Children of `list` with data-i are the items.
 * onMove(from,to) is called once on drop if the order changed.
 */
export function sortable(list, onMove) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = () => [...list.children].filter((c) => c.dataset.i !== undefined);
  list.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button:not(.pgbtn),input,select,textarea,a,label')) return;
    const item = e.target.closest('[data-i]');
    if (!item || item.parentElement !== list) return;
    const touch = e.pointerType === 'touch';
    const sx = e.clientX, sy = e.clientY, id = e.pointerId;
    let x = sx, y = sy, drag = null, timer = null, raf = 0;
    const from = items().indexOf(item);
    const flip = (mutate) => {
      const els = items().filter((el) => el !== item), before = new Map(els.map((el) => [el, el.getBoundingClientRect()]));
      mutate();
      if (reduce) return;
      for (const el of els) {
        const a = before.get(el), b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
        if (!dx && !dy) continue;
        el.style.transition = 'none'; el.style.transform = `translate(${dx}px,${dy}px)`;
        el.getBoundingClientRect();
        el.style.transition = 'transform .2s cubic-bezier(.2,.8,.2,1)'; el.style.transform = '';
      }
    };
    const begin = () => {
      const r = item.getBoundingClientRect();
      const ghost = item.cloneNode(true);
      ghost.removeAttribute('data-i'); ghost.classList.add('ghost');
      Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 100, pointerEvents: 'none' });
      document.body.append(ghost); document.body.classList.add('dragging');
      item.classList.add('ph');
      if (getComputedStyle(list).position === 'static') list.style.position = 'relative';
      drag = { ghost, ox: sx - r.left, oy: sy - r.top };
      if (navigator.vibrate && touch) navigator.vibrate(8);
      tick();
    };
    const place = () => {
      drag.ghost.style.transform = `translate(${x - sx}px,${y - sy}px) scale(1.04) rotate(1.5deg)`;
      // Hit-test against layout (untransformed) boxes, shrunk 25% per side: no flapping while siblings animate.
      const lr = list.getBoundingClientRect();
      const over = items().find((el) => {
        if (el === item) return false;
        const l = lr.left + el.offsetLeft, t = lr.top + el.offsetTop, w = el.offsetWidth, h = el.offsetHeight;
        return x >= l + w * 0.25 && x <= l + w * 0.75 && y >= t + h * 0.25 && y <= t + h * 0.75;
      });
      if (!over) return;
      const arr = items(), oi = arr.indexOf(over), ci = arr.indexOf(item);
      flip(() => (oi > ci ? over.after(item) : over.before(item)));
    };
    const tick = () => {
      if (!drag) return;
      const edge = 70, v = y < edge ? -Math.ceil((edge - y) / 5) : y > innerHeight - edge ? Math.ceil((y - (innerHeight - edge)) / 5) : 0;
      if (v) scrollBy(0, v);
      place(); raf = requestAnimationFrame(tick);
    };
    const move = (ev) => {
      if (ev.pointerId !== id) return; x = ev.clientX; y = ev.clientY;
      if (!drag) {
        const d = Math.hypot(x - sx, y - sy);
        if (touch) { if (d > 8) cleanup(); return; }
        if (d > 5) begin();
      }
    };
    const block = (ev) => { if (drag) ev.preventDefault(); };
    const noClick = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    const cleanup = (fin) => {
      clearTimeout(timer); cancelAnimationFrame(raf);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('touchmove', block);
      document.body.classList.remove('dragging');
      if (!drag) return;
      const d = drag; drag = null;
      addEventListener('click', noClick, { capture: true, once: true }); setTimeout(() => removeEventListener('click', noClick, true), 0);
      const to = items().indexOf(item);
      const done = () => { d.ghost.remove(); item.classList.remove('ph'); if (fin && to !== from) onMove(from, to); };
      const r = item.getBoundingClientRect();
      if (reduce) return done();
      d.ghost.style.transition = 'transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s';
      d.ghost.style.transform = `translate(${r.left - (sx - d.ox)}px,${r.top - (sy - d.oy)}px)`;
      d.ghost.classList.remove('ghost'); d.ghost.classList.add('landing');
      setTimeout(done, 190);
    };
    const up = (ev) => { if (ev.pointerId === id) cleanup(ev.type === 'pointerup'); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('touchmove', block, { passive: false });
    if (touch) timer = setTimeout(begin, 250);
  });
}
export const moveItem = (arr, from, to) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); };
