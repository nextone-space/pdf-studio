import { $, $$, esc, svg, pickFiles, bindDrop, isImage, baseName, download, pdfBlob, preview, busy, msg, fmtSize } from '../lib/util.js';
import { shell } from '../lib/ui.js';
import { store } from '../lib/store.js';
import { PDFDocument } from '../lib/pdf.js';
import { fitCanvas, rotateCanvas, detectQuad, fullQuad, warp, enhance } from '../lib/scan.js';
import JSZip from 'jszip';

const PAPER = { A4: [595.28, 841.89], Letter: [612, 792] };
const MODES = [['color', 'Màu sạch'], ['bw', 'Đen trắng'], ['gray', 'Xám'], ['none', 'Chỉ nắn thẳng']];
const MAX_SRC = 4200; // working resolution kept in memory
const EXPORT_SIDE = 3508; // A4 @ 300 dpi

export default {
  id: 'scan', title: 'Làm sạch ảnh chụp', main: true, icon: 'scan', color: '#0E7490', tint: '#E0F5F9',
  desc: 'Tự cắt viền & nắn thẳng tờ giấy, bỏ nền, khử ám màu và bóng — để in rõ nét.',
  mount(root) {
    const ui = shell(root, 'Làm sạch ảnh chụp', '<button class="btn-dark" id="add">+ Thêm ảnh</button>');
    ui.panel.hidden = false;
    const imgs = []; let cur = -1;
    const S = { mode: 'color', clean: 100, brightness: 0, contrast: 0, sharpen: 30, faint: 30, lines: false, paper: 'A4', margin: 0 };

    ui.work.innerHTML = `<div class="msgbox"></div>
      <div class="hint">Ảnh chụp bằng điện thoại thường bị nghiêng, lẫn nền bàn, ám vàng và có bóng. Công cụ tự tìm tờ giấy; nếu chưa chính xác, kéo 4 chấm xanh về đúng 4 góc.</div>
      <div id="strip" class="row" style="gap:10px;flex-wrap:nowrap;overflow-x:auto;padding:4px 2px"></div>
      <div id="stage" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;align-items:start" hidden>
        <figure style="margin:0" class="stack"><figcaption class="lbl">1 · Ảnh gốc — kéo 4 góc để chọn vùng giấy</figcaption>
          <div id="qbox" style="position:relative;line-height:0;background:#E9ECF2;border-radius:12px;padding:14px;touch-action:none"><div id="qin" style="position:relative;display:inline-block;max-width:100%"></div></div>
          <div class="row"><button class="btn2" id="redetect">Nhận diện lại</button><button class="btn2" id="whole">Dùng cả ảnh</button><button class="btn2" id="rl" aria-label="Xoay trái">${svg('rot', { size: 16 })} Trái</button><button class="btn2" id="rr" aria-label="Xoay phải">Phải ${svg('rot', { size: 16 })}</button></div></figure>
        <figure style="margin:0" class="stack"><figcaption class="lbl">2 · Kết quả</figcaption>
          <div style="background:#E9ECF2;border-radius:12px;padding:14px;line-height:0;text-align:center"><canvas id="res" class="pgcv" style="max-width:100%"></canvas></div>
          <label class="chk"><input type="checkbox" id="cmp">Xem bản chỉ nắn thẳng (chưa làm sạch) để so sánh</label></figure>
      </div>
      <button class="dropslim" id="slim">Kéo ảnh chụp tài liệu vào đây, hoặc nhấp để chọn</button>`;
    ui.panel.innerHTML = `<h2>Làm sạch & tối ưu để in</h2>
      <div class="field"><span class="lbl">Kiểu xử lý</span><div class="grid2" id="modes" style="grid-template-columns:1fr 1fr">${MODES.map(([k, l]) => `<button class="opt" data-k="${k}" aria-pressed="${k === S.mode}">${l}</button>`).join('')}</div></div>
      ${[['clean', 'Xoá nền, ám màu & bóng', 0, 100], ['brightness', 'Độ sáng', -50, 50], ['contrast', 'Tương phản', -50, 50], ['sharpen', 'Độ nét chữ', 0, 100], ['faint', 'Xoá nét mờ (đường kẻ ô)', 0, 100]].map(([k, l, a, b]) => `<div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="s-${k}">${l}</label><span class="small" id="v-${k}"></span></div><input type="range" id="s-${k}" data-k="${k}" min="${a}" max="${b}" value="${S[k]}"></div>`).join('')}
      <label class="chk"><input type="checkbox" id="lines">Xoá đường kẻ ô / kẻ dòng của vở</label>
      <div class="field"><span class="lbl">Khổ giấy khi xuất PDF</span><div class="row" id="paper">${['A4', 'Letter', 'Theo ảnh'].map((p) => `<button class="opt" style="flex:1" data-p="${p}" aria-pressed="${p === S.paper}">${p}</button>`).join('')}</div></div>
      <div class="field"><label class="lbl" for="mg">Lề trang</label><select class="fld" id="mg"><option value="0">Không lề (in tràn)</option><option value="5">Nhỏ (5 mm)</option><option value="10">Vừa (10 mm)</option></select></div>
      <div class="field"><label class="lbl" for="fname">Tên tệp</label><input class="fld" id="fname" value="tai-lieu-sach.pdf"></div>
      <div class="sum"><div><span id="cnt">0 ảnh</span><b>300 dpi</b></div></div>
      <div class="stack" style="margin-top:auto"><button class="cta" id="pdf" disabled>Xuất PDF để in</button><button class="btn2" id="zip" disabled>Tải ảnh đã làm sạch (ZIP)</button><button class="btn2" id="prev" disabled>Xem trước PDF</button></div>`;

    const strip = $('#strip', ui.work), stage = $('#stage', ui.work), qin = $('#qin', ui.work), res = $('#res', ui.work);
    const opts = () => ({ mode: S.mode, clean: S.clean / 100, brightness: S.brightness / 50, contrast: S.contrast / 50, sharpen: S.sharpen / 100, faint: S.faint / 100, lines: S.lines });
    const labels = () => ['clean', 'brightness', 'contrast', 'sharpen', 'faint'].forEach((k) => ($(`#v-${k}`, ui.panel).textContent = (S[k] > 0 && (k === 'brightness' || k === 'contrast') ? '+' : '') + S[k] + (k === 'clean' || k === 'sharpen' || k === 'faint' ? '%' : '')));

    // ---------- live preview ----------
    let timer = 0, showRaw = false;
    const renderResult = () => {
      const im = imgs[cur]; if (!im) return;
      const flat = warp(im.src, im.quad, 1100);
      const out = showRaw ? flat : enhance(flat, opts());
      res.width = out.width; res.height = out.height; res.getContext('2d').drawImage(out, 0, 0);
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(renderResult, 40); };

    // ---------- quad editor ----------
    const drawQuad = () => {
      const im = imgs[cur]; if (!im) return;
      const pts = im.quad.map(([x, y]) => `${x * 100},${y * 100}`).join(' ');
      $('polygon', qin).setAttribute('points', pts);
      $$('.hd', qin).forEach((h, i) => { h.style.left = im.quad[i][0] * 100 + '%'; h.style.top = im.quad[i][1] * 100 + '%'; });
    };
    const buildEditor = () => {
      const im = imgs[cur];
      const disp = fitCanvas(im.src, 1000); disp.style.cssText = 'display:block;max-width:100%;max-height:70vh;height:auto;border-radius:4px';
      qin.innerHTML = '';
      qin.append(disp);
      qin.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" aria-hidden="true"><polygon fill="rgba(47,91,234,.14)" stroke="#2F5BEA" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`);
      ['Góc trên trái', 'Góc trên phải', 'Góc dưới phải', 'Góc dưới trái'].forEach((name, i) => {
        const h = document.createElement('button');
        h.className = 'hd'; h.setAttribute('aria-label', name);
        h.style.cssText = 'position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #fff;background:#2F5BEA;box-shadow:0 1px 6px rgba(0,0,0,.4);cursor:grab;padding:0;touch-action:none';
        h.addEventListener('pointerdown', (e) => {
          e.preventDefault(); h.setPointerCapture(e.pointerId); h.style.cursor = 'grabbing';
          const mv = (ev) => {
            const r = disp.getBoundingClientRect();
            im.quad[i] = [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
            drawQuad(); schedule();
          };
          const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.style.cursor = 'grab'; };
          h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
        });
        h.addEventListener('keydown', (e) => {
          const st = e.shiftKey ? 0.02 : 0.004, d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
          if (!d) return; e.preventDefault();
          im.quad[i] = [Math.min(1, Math.max(0, im.quad[i][0] + d[0])), Math.min(1, Math.max(0, im.quad[i][1] + d[1]))]; drawQuad(); schedule();
        });
        qin.append(h);
      });
      drawQuad(); renderResult();
    };

    // ---------- list ----------
    const drawStrip = () => {
      strip.innerHTML = imgs.map((im, i) => `<div style="position:relative;flex:none"><button class="pgbtn ${i === cur ? 'on' : ''}" data-s="${i}" aria-label="Ảnh ${i + 1}: ${esc(im.name)}" style="width:72px;aspect-ratio:3/4;display:block"></button><button class="ib" data-rm="${i}" aria-label="Xoá ảnh" style="position:absolute;top:-8px;right:-8px;width:26px;height:26px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.25);border-radius:13px">${svg('trash', { size: 12, color: '#B42318' })}</button></div>`).join('');
      $$('[data-s]', strip).forEach((b, i) => { const t = fitCanvas(imgs[i].src, 140); t.style.cssText = 'max-width:100%;max-height:100%'; b.append(t); });
      const n = imgs.length;
      $('#cnt', ui.panel).textContent = `${n} ảnh · ${n} trang`;
      for (const id of ['pdf', 'zip', 'prev']) $('#' + id, ui.panel).disabled = !n;
      stage.hidden = !n;
    };
    const select = (i) => { cur = i; drawStrip(); if (i >= 0) buildEditor(); };
    strip.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.rm) { imgs.splice(+b.dataset.rm, 1); select(Math.min(cur, imgs.length - 1)); } else if (b.dataset.s) select(+b.dataset.s);
    });

    const load = async (file) => {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch { throw new Error(`Không đọc được "${file.name}" (HEIC cần Safari, hoặc chuyển sang JPG/PNG).`); }
      const full = document.createElement('canvas'); full.width = bmp.width; full.height = bmp.height; full.getContext('2d').drawImage(bmp, 0, 0);
      const src = fitCanvas(full, MAX_SRC);
      const { quad } = detectQuad(src);
      return { name: file.name, src, quad };
    };
    const addFiles = async (fs) => {
      fs = fs.filter(isImage); if (!fs.length) return;
      msg(ui.work, '', '');
      await busy('Đang nhận diện tờ giấy…', async () => {
        for (const f of fs) { try { imgs.push(await load(f)); } catch (e) { msg(ui.work, 'err', e.message); } }
      });
      if (imgs.length) select(Math.max(0, imgs.length - fs.length));
    };
    const choose = async () => addFiles(await pickFiles('image/*', true));
    $('#add', ui.head).onclick = $('#slim', ui.work).onclick = choose;
    bindDrop($('#slim', ui.work), addFiles);

    $('#redetect', ui.work).onclick = () => { const im = imgs[cur]; const r = detectQuad(im.src); im.quad = r.quad; drawQuad(); renderResult(); if (!r.found) msg(ui.work, 'note', 'Không tìm thấy tờ giấy rõ ràng — hãy kéo 4 góc bằng tay.'); else msg(ui.work, '', ''); };
    $('#whole', ui.work).onclick = () => { imgs[cur].quad = fullQuad(); drawQuad(); renderResult(); };
    const rot = (q) => { const im = imgs[cur]; im.src = rotateCanvas(im.src, q); im.quad = detectQuad(im.src).quad; drawStrip(); buildEditor(); };
    $('#rl', ui.work).onclick = () => rot(-1); $('#rr', ui.work).onclick = () => rot(1);
    const cmp = $('#cmp', ui.work);
    cmp.addEventListener('change', () => { showRaw = cmp.checked; renderResult(); });

    // ---------- options ----------
    $('#modes', ui.panel).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.mode = b.dataset.k; $$('#modes button', ui.panel).forEach((x) => x.setAttribute('aria-pressed', x === b)); schedule(); };
    ui.panel.addEventListener('input', (e) => { const k = e.target.dataset?.k; if (k && e.target.type === 'range') { S[k] = +e.target.value; labels(); schedule(); } });
    $('#paper', ui.panel).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.paper = b.dataset.p; $$('#paper button', ui.panel).forEach((x) => x.setAttribute('aria-pressed', x === b)); };
    $('#lines', ui.panel).onchange = (e) => { S.lines = e.target.checked; schedule(); };
    labels();

    // ---------- export ----------
    const renderAll = async (setP) => {
      const out = [];
      for (let i = 0; i < imgs.length; i++) {
        setP?.(`Trang ${i + 1}/${imgs.length}`);
        await new Promise((r) => setTimeout(r, 20)); // let the overlay paint
        const cv = enhance(warp(imgs[i].src, imgs[i].quad, EXPORT_SIDE), opts());
        const png = S.mode === 'bw';
        const blob = await new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
        out.push({ cv, blob, png, name: `${baseName(imgs[i].name)}_sach.${png ? 'png' : 'jpg'}` });
      }
      return out;
    };
    const buildPdf = async (setP) => {
      const pages = await renderAll(setP);
      const doc = await PDFDocument.create(), m = +$('#mg', ui.panel).value * 2.8346;
      for (const p of pages) {
        const emb = p.png ? await doc.embedPng(new Uint8Array(await p.blob.arrayBuffer())) : await doc.embedJpg(new Uint8Array(await p.blob.arrayBuffer()));
        let pw, ph;
        if (S.paper === 'Theo ảnh') { pw = p.cv.width * 0.24 + m * 2; ph = p.cv.height * 0.24 + m * 2; }
        else { [pw, ph] = PAPER[S.paper]; if (p.cv.width > p.cv.height) [pw, ph] = [ph, pw]; }
        const page = doc.addPage([pw, ph]);
        const k = Math.min((pw - m * 2) / p.cv.width, (ph - m * 2) / p.cv.height), w = p.cv.width * k, h = p.cv.height * k;
        page.drawImage(emb, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
      return doc.save();
    };
    $('#pdf', ui.panel).onclick = async () => {
      try { const b = await busy('Đang xử lý ảnh độ phân giải cao…', buildPdf); const n = $('#fname', ui.panel).value.trim() || 'tai-lieu-sach.pdf'; download(pdfBlob(b), /\.pdf$/i.test(n) ? n : n + '.pdf'); msg(ui.work, 'okmsg', `Đã xuất PDF ${imgs.length} trang (${fmtSize(b.length)}) — sẵn sàng để in.`); }
      catch (e) { msg(ui.work, 'err', e?.message || String(e)); }
    };
    $('#prev', ui.panel).onclick = async () => { try { preview(pdfBlob(await busy('Đang tạo bản xem trước…', buildPdf))); } catch (e) { msg(ui.work, 'err', e?.message || String(e)); } };
    $('#zip', ui.panel).onclick = async () => {
      try {
        const z = new JSZip();
        await busy('Đang xử lý ảnh…', async (p) => { (await renderAll(p)).forEach((o) => z.file(o.name, o.blob)); });
        download(await z.generateAsync({ type: 'blob' }), 'anh-da-lam-sach.zip');
      } catch (e) { msg(ui.work, 'err', e?.message || String(e)); }
    };

    const taken = store.take(isImage);
    if (taken.length) addFiles(taken);
  },
};
