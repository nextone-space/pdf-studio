import { $, $$, download, pdfBlob, preview, busy, msg, parseRanges, lazyThumbs, baseName } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import { PDFDocument, degrees } from '../lib/pdf.js';

export default {
  id: 'rotate', title: 'Xoay trang', icon: 'rot', color: '#C2560C', tint: '#FFF1E6',
  desc: 'Xoay từng trang hoặc cả tệp, rồi lưu lại.',
  mount(root) {
    return singlePdf(root, 'Xoay trang', async ({ work, panel, file, pdf }) => {
      const N = pdf.numPages; const rot = Array(N).fill(0);
      work.innerHTML = `<div class="row"><button class="btn2" id="aL">Xoay tất cả sang trái</button><button class="btn2" id="aR">Xoay tất cả sang phải</button><span style="flex:1"></span><button class="btn2" id="odd">Xoay trang lẻ</button><button class="btn2" id="even">Xoay trang chẵn</button><button class="btn2" id="rs">Đặt lại</button></div>
        <div class="hint">Nhấp vào một trang để xoay 90° theo chiều kim đồng hồ. Trang đã đổi hướng có viền xanh.</div><div class="msgbox"></div><div class="grid" id="grid"></div>`;
      panel.innerHTML = `<h2>Áp dụng cho</h2>
        <div class="stack"><label class="chk"><input type="radio" name="sc" value="all" checked>Các trang tôi đã xoay</label><label class="chk"><input type="radio" name="sc" value="range">Thêm 90° cho một khoảng trang</label><input class="fld" id="rng" placeholder="Ví dụ: 2-5, 8" aria-label="Khoảng trang"></div>
        <div class="sum"><span class="lbl">Tóm tắt</span><div><span>Trang đổi hướng</span><b id="ch"></b></div><div><span>Giữ nguyên</span><b id="kp"></b></div></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go">Lưu PDF đã xoay</button><button class="btn2" id="prev">Xem trước</button></div>`;
      const grid = $('#grid', work), cells = [];
      for (let n = 1; n <= N; n++) {
        const d = document.createElement('div'); d.className = 'pg';
        d.innerHTML = `<button class="pgbtn" aria-label="Xoay trang ${n}" style="background:#EEF0F4"></button><span class="small" id="l${n}"></span>`;
        d.firstElementChild.onclick = () => { rot[n - 1] = (rot[n - 1] + 90) % 360; sync(); };
        grid.append(d); cells.push({ n, el: d.firstElementChild });
      }
      lazyThumbs(pdf, cells, 200);
      const sync = () => {
        cells.forEach((c) => { const r = rot[c.n - 1]; c.el.classList.toggle('on', !!r); const cv = c.el.querySelector('canvas'); if (cv) { cv.style.transform = `rotate(${r}deg)`; cv.style.maxWidth = r % 180 ? '72%' : '100%'; cv.style.maxHeight = r % 180 ? '72%' : '100%'; } $('#l' + c.n, grid).textContent = `Trang ${c.n} · ${r}°`; });
        const ch = rot.filter(Boolean).length; $('#ch', panel).textContent = `${ch} / ${N}`; $('#kp', panel).textContent = N - ch;
      };
      const mo = new MutationObserver(sync); cells.forEach((c) => mo.observe(c.el, { childList: true }));
      const all = (d) => { rot.forEach((_, i) => (rot[i] = (rot[i] + d) % 360)); sync(); };
      $('#aL', work).onclick = () => all(270); $('#aR', work).onclick = () => all(90);
      $('#odd', work).onclick = () => { rot.forEach((r, i) => { if (i % 2 === 0) rot[i] = (r + 90) % 360; }); sync(); };
      $('#even', work).onclick = () => { rot.forEach((r, i) => { if (i % 2 === 1) rot[i] = (r + 90) % 360; }); sync(); };
      $('#rs', work).onclick = () => { rot.fill(0); sync(); };
      const build = async () => {
        const eff = rot.slice();
        if ($('input[name=sc]:checked', panel).value === 'range') { eff.fill(0); parseRanges($('#rng', panel).value, N).forEach((n) => (eff[n - 1] = 90)); }
        if (!eff.some(Boolean)) throw new Error('Chưa có trang nào được xoay.');
        const d = await PDFDocument.load(await file.arrayBuffer());
        d.getPages().forEach((p, i) => { if (eff[i]) p.setRotation(degrees((p.getRotation().angle + eff[i]) % 360)); });
        return d.save();
      };
      $('#go', panel).onclick = async () => { try { const b = await busy('Đang lưu…', build); download(pdfBlob(b), baseName(file.name) + '_xoay.pdf'); msg(work, 'okmsg', 'Đã lưu PDF đã xoay.'); } catch (e) { msg(work, 'err', e.message || String(e)); } };
      $('#prev', panel).onclick = async () => { try { preview(pdfBlob(await busy('Đang tạo bản xem trước…', build))); } catch (e) { msg(work, 'err', e.message || String(e)); } };
      sync();
    });
  },
};
